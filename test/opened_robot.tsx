// A robot's panels, those a real Tassello gives phones, run as the app runs
// them (load.ts): what is on the screen, and what a person does there

import { randomBytes } from 'crypto';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { MobileCode, MobileHost, MobileSocket } from '../src/contract/mobile';
import type { Target } from '../src/native/connection';
import { load } from '../src/panels/load';
import type { ModuleCode } from '../src/panels/run';
import { reactNative, shapes } from '../src/panels/shared';
import { loadSkia } from './skia';
import { NodeConnection } from './node_connection';
import { ADMIN } from './tassello';

export interface Touch {
  id: number;
  x: number;
  y: number;
}

// The fingers on a view, given to its gesture by the tests
const gestures = {
  usePanGesture: (config: unknown) => config,
  GestureDetector: ({ children }: { gesture: unknown; children: React.ReactNode }) => children,
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
};

export class OpenedRobot {
  readonly connection = new NodeConnection();
  readonly sockets: MobileSocket[] = [];
  // The pages opened in the browser
  readonly pages: string[] = [];
  // The phone's clipboard, over time
  readonly copied: string[] = [];
  readonly kept = new Map<string, string>();
  // How many times its panels were left
  left = 0;
  // The robot's files kept on the phone, by name
  readonly saved = new Map<string, Buffer>();
  // Those chosen on the phone when asked
  files: { name: string; data: Buffer }[] = [];
  readonly address: string;
  id = '';
  private tree!: ReactTestRenderer;

  constructor(address: string) {
    this.address = address;
  }

  async open(): Promise<void> {
    const { address, connection } = this;
    const { identity } = await connection.identify(address);
    this.id = identity.id;
    const target = { id: identity.id, address, fingerprint: null };
    expect((await connection.signIn(target, ADMIN, 'Test phone')).status).toBe(201);

    const host = this.phone(target, identity.name);
    const { modules } = JSON.parse((await host.request('GET', '/api/mobile', null)).body) as MobileCode;
    const code = await Promise.all(
      modules.map(async ({ plugin, part, version, url }) => {
        const { body } = await host.request('GET', url, null);
        return { plugin, part, version, code: () => body };
      }),
    );
    await this.show(code, host);
  }

  // What the app gives a robot's code
  phone(target: Target = { id: 'demo', address: this.address, fingerprint: null }, title = 'Demo robot'): MobileHost {
    const { address, connection } = this;
    return {
      contract: 1,
      robot: { name: title, address },
      request: (method, url, body) => connection.request(target, method, url, body ?? undefined),
      bytes: async (url) => {
        const { status, bytes } = await connection.bytes(target, url);
        return { status, body: bytes };
      },
      save: (url, name) => ({
        result: connection.bytes(target, url).then(({ status, bytes }) => {
          this.saved.set(name, Buffer.from(bytes));
          return { status, body: '' };
        }),
        cancel: () => {},
      }),
      saveText: async (text, name) => {
        this.saved.set(name, Buffer.from(text));
        return true;
      },
      pick: async () => this.files.map(({ name, data }, i) => ({ id: `${i}`, name, size: data.length })),
      readText: async (file) => this.files[Number(file.id)].data.toString(),
      upload: (file, url, progress) => {
        const { data } = this.files[Number(file.id)];
        progress(data.length);
        return { result: connection.request(target, 'POST', url, data), cancel: () => {} };
      },
      random: (size) => new Uint8Array(randomBytes(size)).buffer,
      kept: (key) => this.kept.get(key) ?? null,
      keep: (key, text) => {
        if (text === null) {
          this.kept.delete(key);
        } else {
          this.kept.set(key, text);
        }
        return true;
      },
      copy: (text) => this.copied.push(text),
      paste: async () => this.copied.at(-1) ?? '',
      open: (url, listener) => {
        const socket = connection.open(target, url, listener);
        this.sockets.push(socket);
        return socket;
      },
      openUrl: (url) => this.pages.push(url),
      close: () => void this.left++,
      drawn: () => {},
    };
  }

  async show(code: ModuleCode[], host: MobileHost): Promise<void> {
    const shared = {
      react: React,
      'react/jsx-runtime': jsxRuntime,
      'react-native': reactNative,
      'react-native-svg': shapes,
      '@shopify/react-native-skia': await loadSkia(),
      'react-native-gesture-handler': gestures,
      'tassello/gl': { GlSurface: () => null },
    };
    const { Panels, plugins } = load(code, shared, host)!;
    await act(async () => void (this.tree = create(<Panels plugins={plugins} />)));
  }

  async close(): Promise<void> {
    await act(async () => this.tree?.unmount());
  }

  // What is written, and what a screen reader says
  screen(): string[] {
    const said: string[] = [];
    for (const { props, type } of this.tree.root.findAll((node) => typeof node.type === 'string')) {
      if (typeof props.accessibilityLabel === 'string') {
        said.push(props.accessibilityLabel);
      }
      // Of the dial
      if (typeof props.content === 'string') {
        said.push(props.content);
      }
      const parts = (type as string).includes('Text') ? React.Children.toArray(props.children) : [];
      if (parts.length > 0 && parts.every((part) => typeof part === 'string' || typeof part === 'number')) {
        said.push(parts.join(''));
      }
    }
    return said;
  }

  async shows(what: RegExp, ms = 5000): Promise<string> {
    for (const end = Date.now() + ms; ; ) {
      const found = this.screen().find((text) => what.test(text));
      if (found !== undefined) {
        return found;
      }
      if (Date.now() > end) {
        throw new Error(`Not on the screen: ${what}\n${this.screen().join('\n')}`);
      }
      await this.wait(50);
    }
  }

  async gone(what: RegExp, ms = 5000): Promise<void> {
    for (const end = Date.now() + ms; this.screen().some((text) => what.test(text)); ) {
      if (Date.now() > end) {
        throw new Error(`Still on the screen: ${what}`);
      }
      await this.wait(50);
    }
  }

  async wait(ms: number): Promise<void> {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
  }

  findAll(what: (props: ReactTestInstance['props'], type: unknown) => boolean): ReactTestInstance[] {
    return this.tree.root.findAll(({ props, type }) => what(props, type));
  }

  find(what: (props: ReactTestInstance['props'], type: unknown) => boolean): ReactTestInstance {
    const [found] = this.findAll(what);
    if (!found) {
      throw new Error('Not on the screen');
    }
    return found;
  }

  async press(label: string): Promise<void> {
    const has = (node: ReactTestInstance) =>
      node.props.accessibilityLabel === label || node.findAll(({ props }) => props.children === label).length > 0;
    const buttons = this.tree.root.findAll((node) => typeof node.props.onPress === 'function' && has(node));
    // The innermost
    await act(async () => void buttons[buttons.length - 1].props.onPress());
  }

  // As if the phone had laid it out so
  async layOut(what: ReactTestInstance, width: number, height: number): Promise<void> {
    await act(async () => what.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
  }

  async touch(label: string, how: 'Down' | 'Move' | 'Up' | 'Cancel', ...changedTouches: Touch[]): Promise<void> {
    const [detector] = this.tree.root.findAll(
      ({ props, type }) => type === gestures.GestureDetector && props.children.props.accessibilityLabel === label,
    );
    await act(async () => detector.props.gesture[`onTouches${how}`]({ changedTouches }));
  }
}
