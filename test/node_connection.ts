// How the app reaches robots (src/native/connection.ts), on Node: for testing
// the contract against a real Tassello, and what the native one is checked by.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { TLSSocket } from 'node:tls';

import { WebSocket } from 'ws';

import { proofText, type MobileSocket, type MobileSocketListener } from '../src/contract/mobile';
import {
  ReachError,
  type Answer,
  type Credentials,
  type Reached,
  type RobotConnection,
  type Target,
} from '../src/native/connection';
import { readIdentity } from '../src/robots/robot';

interface Seen extends Answer {
  bytes: Buffer;
  fingerprint: string | null;
  trusted: boolean;
}

const TIMEOUT_MS = 5000;

export class NodeConnection implements RobotConnection {
  // By robot
  readonly keys = new Map<string, { device: string; key: string }>();

  async identify(address: string): Promise<Reached> {
    const { body, fingerprint, trusted } = await this.send(address, undefined, 'GET', '/api/identity');
    const identity = readIdentity(body);
    if (!identity) {
      throw new ReachError('unreachable', 'Not a Tassello');
    }
    return { identity, fingerprint, trusted };
  }

  async signIn(target: Target, credentials: Credentials, phone: string): Promise<Answer> {
    await this.check(target);
    const answer = await this.send(
      target.address,
      target.fingerprint,
      'POST',
      '/api/auth/devices',
      JSON.stringify({ name: phone, ...credentials }),
    );
    if (answer.status !== 201) {
      return { status: answer.status, body: answer.body };
    }
    const { key, ...rest } = JSON.parse(answer.body) as { key: string; info: { id: string } };
    this.keys.set(target.id, { device: rest.info.id, key });
    return { status: 201, body: JSON.stringify(rest) };
  }

  async request(target: Target, method: string, path: string, body?: string | Buffer): Promise<Answer> {
    const { status, bytes } = await this.exchange(target, method, path, body);
    return { status, body: bytes.toString() };
  }

  async bytes(target: Target, path: string): Promise<{ status: number; bytes: ArrayBuffer }> {
    const { status, bytes } = await this.exchange(target, 'GET', path);
    return { status, bytes: new Uint8Array(bytes).buffer };
  }

  private async exchange(
    target: Target,
    method: string,
    path: string,
    body?: string | Buffer,
  ): Promise<{ status: number; bytes: Buffer }> {
    const seen = await this.check(target);
    const known = this.keys.get(target.id);
    if (known && !(await this.proves(target, known, seen))) {
      return { status: 401, bytes: Buffer.alloc(0) };
    }
    return this.send(target.address, target.fingerprint, method, path, body, known?.key);
  }

  // Over HTTP only
  open({ id, address }: Target, path: string, listener: MobileSocketListener): MobileSocket {
    const socket = new WebSocket(`ws://${address}${path}`, { headers: { Authorization: `Bearer ${this.keys.get(id)?.key}` } });
    socket.binaryType = 'arraybuffer';
    socket.on('open', () => listener.opened());
    socket.on('message', (data, binary) => (binary ? listener.bytes(data as ArrayBuffer) : listener.text(data.toString())));
    socket.on('close', (code, reason) => listener.closed(code, reason.toString()));
    // Told by its close
    socket.on('error', () => {});
    return {
      send(text) {
        const open = socket.readyState === WebSocket.OPEN;
        if (open) {
          socket.send(text);
        }
        return open;
      },
      close: () => socket.close(),
    };
  }

  async forget(id: string, target: Target | null): Promise<void> {
    if (target && this.keys.has(id)) {
      await this.request(target, 'DELETE', '/api/auth/devices/self').catch(() => {});
    }
    this.keys.delete(id);
  }

  // It is the robot that answers there, by what it says
  private async check({ id, address, fingerprint }: Target): Promise<Seen> {
    const seen = await this.send(address, fingerprint, 'GET', '/api/identity');
    if (readIdentity(seen.body)?.id !== id) {
      throw new ReachError('unreachable', 'Another robot has that address');
    }
    return seen;
  }

  // false: the key ended
  private async proves(
    { id, address, fingerprint }: Target,
    { device, key }: { device: string; key: string },
    seen: Seen,
  ): Promise<boolean> {
    const nonce = randomBytes(16).toString('base64url');
    const { status, body } = await this.send(
      address,
      fingerprint,
      'POST',
      `/api/auth/devices/${device}/proof`,
      JSON.stringify({ nonce }),
    );
    if (status === 404) {
      return false;
    }
    const secret = createHash('sha256').update(key).digest();
    const expected = [seen.fingerprint, null].map((each) =>
      createHmac('sha256', secret).update(proofText(id, nonce, each)).digest('base64url'),
    );
    if (status !== 200 || !expected.includes((JSON.parse(body) as { proof: string }).proof)) {
      throw new ReachError('impostor', 'It cannot prove it is the robot');
    }
    return true;
  }

  // fingerprint: undefined for any certificate
  private send(
    address: string,
    fingerprint: string | null | undefined,
    method: string,
    path: string,
    body?: string | Buffer,
    key?: string,
  ): Promise<Seen> {
    const secure = address.startsWith('https://');
    const type = typeof body === 'object' ? 'application/octet-stream' : 'application/json';
    const headers: Record<string, string> = { 'X-Dashboard-Client': 'phone', 'Content-Type': type };
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }
    return new Promise((resolve, reject) => {
      const fail = (e: Error) => reject(e instanceof ReachError ? e : new ReachError('unreachable', e.message));
      const request = (secure ? https : http).request(`${secure ? address : `http://${address}`}${path}`, {
        method,
        headers,
        agent: false,
        timeout: TIMEOUT_MS,
        // Checked below
        ...(secure && { rejectUnauthorized: false }),
      });
      let seen: { fingerprint: string | null; trusted: boolean } = { fingerprint: null, trusted: false };
      request.on('socket', (socket) => {
        const send = () => request.end(body);
        if (!secure) {
          return send();
        }
        // Nothing is sent before the certificate is seen
        socket.once('secureConnect', () => {
          const tls = socket as TLSSocket;
          const certificate = createHash('sha256').update(tls.getPeerCertificate().raw).digest('base64url');
          seen = { fingerprint: certificate, trusted: tls.authorized };
          if (fingerprint !== undefined && !tls.authorized && certificate !== fingerprint) {
            request.destroy(new ReachError('certificate', 'Not the certificate confirmed'));
          } else {
            send();
          }
        });
      });
      request.on('timeout', () => request.destroy(new Error('No answer')));
      request.on('error', fail);
      request.on('response', (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', fail);
        response.on('end', () => {
          const bytes = Buffer.concat(chunks);
          resolve({ status: response.statusCode ?? 0, body: bytes.toString(), bytes, ...seen });
        });
      });
    });
  }
}
