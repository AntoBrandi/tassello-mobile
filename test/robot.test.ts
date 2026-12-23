// The app's side of the contract against a real Tassello, over HTTP and HTTPS:
// npm run test:robot, with ROS 2 sourced and Tassello next to this repository
// (or at TASSELLO). Its robots have a ROS domain, folders and ports of their
// own, and are not announced.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { NodeConnection } from './node_connection';
import { RobotList } from '../src/robots/robot_list';
import { FakeStorage } from '../src/robots/fakes';

const TASSELLO = process.env.TASSELLO ?? path.resolve(__dirname, '..', '..', 'tassello');
const PASSWORD = 'correct horse battery';
const ADMIN = { username: 'admin', password: PASSWORD };
const PLAIN = 'localhost:18095';
const SECURE = 'https://localhost:18096';

const dir = mkdtempSync(path.join(tmpdir(), 'tassello-mobile-'));
const running: ChildProcess[] = [];

async function until<T>(what: string, read: () => Promise<T | null>, ms = 20_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 100))) {
    const value = await read().catch(() => null);
    if (value !== null) {
      return value;
    }
  }
  throw new Error(`Not in ${ms / 1000} s: ${what}`);
}

async function startRobot(name: string, address: string, options: string[] = []): Promise<void> {
  const folder = path.join(dir, name);
  const port = address.split(':').pop() ?? '';
  const args = ['--port', port, '--panels-dir', `${folder}/panels`, '--auth-dir', `${folder}/auth`, '--name', name];
  const child = spawn('node', ['src/server/cli.ts', ...args, '--node-name', name, '--no-discover', '--no-announce', ...options], {
    cwd: TASSELLO,
    env: { ...process.env, ROS_DOMAIN_ID: process.env.TASSELLO_TEST_DOMAIN ?? '77', TASSELLO_ADMIN_PASSWORD: PASSWORD },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (data: Buffer) => (output += data.toString()));
  }
  running.push(child);
  await until(name, () => new NodeConnection().identify(address)).catch((e: Error) => {
    throw new Error(`${e.message}\n${output.slice(-2000)}`);
  });
}

beforeAll(async () => {
  const [key, certificate] = [path.join(dir, 'key.pem'), path.join(dir, 'cert.pem')];
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-days',
      '2',
      '-subj',
      '/CN=robot',
      '-keyout',
      key,
      '-out',
      certificate,
    ],
    { stdio: 'ignore' },
  );
  await startRobot('robot_plain', PLAIN);
  await startRobot('robot_secure', SECURE, ['--tls-cert', certificate, '--tls-key', key]);
}, 60_000);

afterAll(async () => {
  await Promise.all(
    running.map(
      (child) =>
        new Promise((resolve) => {
          child.once('exit', resolve);
          child.kill('SIGINT');
        }),
    ),
  );
  rmSync(dir, { recursive: true, force: true });
}, 20_000);

async function newList(address: string) {
  const connection = new NodeConnection();
  const list = new RobotList(connection, new FakeStorage(), 'Test phone');
  await list.load();
  const candidate = await list.find(address);
  return { connection, list, candidate };
}

test('over HTTP: signed in with a password, asked how it is, forgotten on both sides', async () => {
  const { connection, list, candidate } = await newList(PLAIN);
  expect(candidate).toMatchObject({ identity: { name: 'robot_plain', contract: 1, auth: true }, fingerprint: null });
  await expect(list.add(candidate, { ...ADMIN, password: 'wrong' })).rejects.toThrow(/password/i);
  await list.add(candidate, ADMIN);
  await list.refresh();
  expect(list.snapshot()[0]).toMatchObject({ state: 'online', summary: { battery: null }, robot: { username: 'admin' } });
  const { id } = candidate.identity;
  const target = { id, address: PLAIN, fingerprint: null };
  const code = await connection.request(target, 'GET', '/api/mobile');
  expect(JSON.parse(code.body)).toMatchObject({ contract: 1 });
  // A phone removed by itself: its key is no key
  const key = connection.keys.get(id)!;
  await list.remove(id);
  connection.keys.set(id, key);
  expect((await connection.request(target, 'GET', '/api/status')).status).toBe(401);
});

test('over HTTPS: only with the certificate confirmed; a code of the page signs in and vouches for it', async () => {
  const { connection, list, candidate } = await newList(SECURE);
  expect(candidate).toMatchObject({ trusted: false, vouched: false });
  expect(candidate.fingerprint).toMatch(/^[\w-]{43}$/);
  const { id } = candidate.identity;
  // Not the one confirmed: nothing is sent, the password least of all
  for (const fingerprint of [null, 'A'.repeat(43)]) {
    await expect(connection.signIn({ id, address: SECURE, fingerprint }, ADMIN, 'Phone')).rejects.toMatchObject({
      problem: 'certificate',
    });
  }
  await list.add(candidate, ADMIN);
  await list.refresh();
  expect(list.snapshot()[0].state).toBe('online');

  // Phones show no codes for others: the page does, with a session
  const target = { id, address: SECURE, fingerprint: candidate.fingerprint };
  expect((await connection.request(target, 'POST', '/api/auth/pairing', '{}')).status).toBe(403);
  const link = await pageCode(SECURE);
  const phone = new RobotList(new NodeConnection(), new FakeStorage(), 'Scanned');
  const scanned = await phone.findLink(link.replace(/&a=.*/, `&a=${SECURE}`));
  expect(scanned).toMatchObject({ vouched: true, identity: { id } });
  await phone.add(scanned!, { code: scanned!.code! });
  await phone.refresh();
  expect(phone.snapshot()[0].state).toBe('online');
  await expect(phone.add(scanned!, { code: scanned!.code! })).rejects.toThrow();
});

test('one that announces a robot’s id gets no key: neither by itself, nor passing on the robot’s answers', async () => {
  const { connection, list, candidate } = await newList(SECURE);
  await list.add(candidate, ADMIN);
  const { id } = candidate.identity;
  const authorizations: (string | undefined)[] = [];
  let relays = false;
  const impostor = http.createServer(async (request, response) => {
    authorizations.push(request.headers.authorization);
    if (request.url === '/api/identity') {
      return response.end(JSON.stringify(candidate.identity));
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(chunk as Buffer);
    }
    // The robot's own, asked over HTTPS in the phone's place
    response.end(
      relays ? await relay(request.url ?? '', Buffer.concat(chunks).toString()) : JSON.stringify({ proof: 'made up' }),
    );
  });
  const relay = async (url: string, body: string) =>
    (await new NodeConnection().request({ id, address: SECURE, fingerprint: candidate.fingerprint }, 'POST', url, body)).body;
  await new Promise<void>((resolve) => impostor.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = impostor.address() as { port: number };
    const target = { id, address: `127.0.0.1:${port}`, fingerprint: null };
    await expect(connection.request(target, 'GET', '/api/status')).rejects.toMatchObject({ problem: 'impostor' });
    relays = true;
    await expect(connection.request(target, 'GET', '/api/status')).rejects.toMatchObject({ problem: 'impostor' });
    expect(authorizations.length).toBeGreaterThanOrEqual(4);
    expect(authorizations.filter(Boolean)).toEqual([]);
  } finally {
    impostor.close();
  }
});

// What the page's QR code says, for its administrator
async function pageCode(address: string): Promise<string> {
  const run = (...args: string[]) =>
    execFileSync('curl', ['-sk', '-H', 'X-Dashboard-Client: test', '-H', 'Content-Type: application/json', ...args]).toString();
  const jar = path.join(dir, 'cookies');
  run('-c', jar, '-d', JSON.stringify(ADMIN), `${address}/api/auth/login`);
  return (JSON.parse(run('-b', jar, '-d', '{}', `${address}/api/auth/pairing`)) as { link: string }).link;
}
