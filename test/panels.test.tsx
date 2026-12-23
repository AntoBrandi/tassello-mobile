// The panels a real Tassello gives phones, run as the app runs them (load.ts)
// and used: npm run test:robot, with ROS 2 sourced and Tassello built

import { cpSync } from 'node:fs';
import path from 'node:path';

import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { MobileCode, MobileHost, MobileSocket } from '../src/contract/mobile';
import { load } from '../src/panels/load';
import { reactNative, shapes } from '../src/panels/shared';
import { NodeConnection } from './node_connection';
import { ADMIN, TestRobots } from './tassello';

jest.setTimeout(30_000);

const ADDRESS = 'localhost:18097';
const robots = new TestRobots();
const connection = new NodeConnection();
const sockets: MobileSocket[] = [];
const opened: string[] = [];
let tree: ReactTestRenderer;

beforeAll(async () => {
  cpSync(path.join(__dirname, 'panels'), path.join(robots.dir, 'warehouse', 'panels'), { recursive: true });
  await robots.start('warehouse', ADDRESS, ['--plugin', path.join(__dirname, 'wheels')]);
  const { identity } = await connection.identify(ADDRESS);
  const target = { id: identity.id, address: ADDRESS, fingerprint: null };
  expect((await connection.signIn(target, ADMIN, 'Test phone')).status).toBe(201);

  const host: MobileHost = {
    contract: 1,
    robot: { name: identity.name, address: ADDRESS },
    request: (method, url, body) => connection.request(target, method, url, body ?? undefined),
    open(url, listener) {
      const socket = connection.open(target, url, listener);
      sockets.push(socket);
      return socket;
    },
    openUrl: (url) => opened.push(url),
    close: () => {},
    drawn: () => {},
  };
  const { modules } = JSON.parse((await host.request('GET', '/api/mobile', null)).body) as MobileCode;
  const code = await Promise.all(
    modules.map(async ({ plugin, version, url }) => ({ plugin, version, code: (await host.request('GET', url, null)).body })),
  );
  const shared = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react-native': reactNative,
    'react-native-svg': shapes,
    '@shopify/react-native-skia': {},
    'react-native-gesture-handler': {},
  };
  const { Panels, plugins } = load(code, shared, host)!;
  await act(async () => void (tree = create(<Panels plugins={plugins} />)));
}, 60_000);

afterAll(async () => {
  await act(async () => tree?.unmount());
  await robots.stop();
}, 20_000);

// What is written, and what a screen reader says
function screen(): string[] {
  const said: string[] = [];
  for (const { props, type } of tree.root.findAll((node) => typeof node.type === 'string')) {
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

async function shows(what: RegExp, ms = 5000): Promise<string> {
  for (const end = Date.now() + ms; ; ) {
    const found = screen().find((text) => what.test(text));
    if (found !== undefined) {
      return found;
    }
    if (Date.now() > end) {
      throw new Error(`Not on the screen: ${what}\n${screen().join('\n')}`);
    }
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
  }
}

async function gone(what: RegExp, ms = 5000): Promise<void> {
  for (const end = Date.now() + ms; screen().some((text) => what.test(text)); ) {
    if (Date.now() > end) {
      throw new Error(`Still on the screen: ${what}`);
    }
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
  }
}

const hasText = (node: ReactTestInstance, label: string) =>
  node.props.accessibilityLabel === label || node.findAll(({ props }) => props.children === label).length > 0;

async function press(label: string): Promise<void> {
  const buttons = tree.root.findAll((node) => typeof node.props.onPress === 'function' && hasText(node, label));
  // The innermost
  await act(async () => void buttons[buttons.length - 1].props.onPress());
}

test('the panels, with the status bar, a plugin’s widgets, and those only the page has', async () => {
  await shows(/^warehouse$/);
  await shows(/^Second$/);
  await shows(/^CPU \d+%/);
  await shows(/^ROS_DOMAIN_ID \d+/);
  await shows(/^Four wheels$/);
  await shows(/^Gauge of \/wheels: /);
  await shows(/^This widget failed: no wheels$/);
  await shows(/^other\.thing: only in the browser/);
  await press('Camera: only in the browser. Open it there');
  expect(opened).toEqual([`http://${ADDRESS}/#/demo`]);
});

test('a command is asked about, run, and its outcome told', async () => {
  await press('Ask first');
  await shows(/^Run "Ask first"\?$/);
  await shows(/^echo asked; exit 3$/);
  await press('Cancel');
  expect(screen().join()).not.toContain('Run "Ask first"?');
  await press('Ask first');
  await press('Run');
  await shows(/^✗ Exit code 3$/);
  await press('Empty');
  await shows(/^"Empty" has no command/);
  await press('Count');
  await shows(/line 1\nline 2\nline 3/);
  await shows(/^✓ Done$/);
});

test('the speedometer follows the robot’s commands, on a scale the plugin set', async () => {
  const dial = tree.root.findAll(({ props }) => props.onLayout && /m\/s$/.test(props.accessibilityLabel ?? ''))[0];
  await act(async () => dial.props.onLayout({ nativeEvent: { layout: { width: 200, height: 172 } } }));
  await shows(/^0\.8$/);
  await press('Drive');
  await shows(/^0\.50 m\/s$/);
  await shows(/^ω 0\.25 rad\/s\s+\/cmd_vel$/);
  await press('Drive');
  await press('Stop');
  await gone(/^Running/);
  // No longer commanded: taken as stopped
  await shows(/^0\.00 m\/s$/);
});

test('another panel, then the first again; a connection lost and found', async () => {
  await press('Second');
  await shows(/^This panel is empty$/);
  await press('Demo');
  await shows(/^Gauge of/);
  const before = sockets.length;
  await act(async () => sockets.forEach((socket) => socket.close()));
  await shows(/^Connection lost$/);
  await gone(/^(Connection lost|Connecting…)$/);
  expect(sockets.length).toBeGreaterThan(before);
});

test('a phone the robot forgets is told so', async () => {
  const [id] = connection.keys.keys();
  const answer = await connection.request({ id, address: ADDRESS, fingerprint: null }, 'DELETE', '/api/auth/devices/self');
  expect(answer.status).toBe(204);
  await shows(/no longer knows this phone/);
});
