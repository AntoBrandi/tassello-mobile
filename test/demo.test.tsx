// The demo robot the app holds, opened: npm run test:robot, with Tassello built

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { act } from 'react-test-renderer';

import type { MobileHost } from '../src/contract/mobile';
import { demoHost } from '../src/panels/load';
import { OpenedRobot } from './opened_robot';
import { TASSELLO } from './tassello';

jest.setTimeout(30_000);

const read = (...file: string[]) => readFileSync(path.join(TASSELLO, 'dist', ...file), 'utf8');
const robot = new OpenedRobot('demo');

beforeAll(async () => {
  expect(existsSync(path.join(TASSELLO, 'dist', 'demo', 'demo.js'))).toBe(true);
  // Asked nothing: it is no robot on a network
  const nobody = () => {
    throw new Error('The phone’s network was used');
  };
  const phone = { ...robot.phone(), request: nobody, bytes: nobody, open: nobody } as MobileHost;
  const modules = readdirSync(path.join(TASSELLO, 'dist', 'mobile')).map((name) => ({
    plugin: null,
    part: name === 'index.js' ? null : name,
    version: 'demo',
    code: () => read('mobile', name),
  }));
  await robot.show(modules, demoHost(read('demo', 'demo.js'), phone));
}, 30_000);

afterAll(() => robot.close());

test('its panels are shown, and nothing in them fails', async () => {
  await robot.shows(/^Demo robot$/);
  await robot.shows(/^CPU \d+%/);
  for (const [name, shown] of [
    ['Robot', /^Go to the dock$/],
    ['Health', /^base, OK/],
    ['Log', /Found on the map, at the dock/],
    ['Drive', /^CPU \d+%/],
  ] as const) {
    await robot.press(name);
    await robot.shows(shown);
    await robot.wait(300);
    expect(robot.screen().filter((text) => /failed|only in the browser|has none|not found/i.test(text))).toEqual([]);
  }
});

test('it goes on its tour, and is stopped', async () => {
  await robot.press('Robot');
  await robot.press('Tour of the rooms');
  await robot.shows(/To room 1 of 4/);
  await robot.shows(/^0\.[1-9]\d? m\/s$/);
  await robot.press('Tour of the rooms');
  await robot.shows(/^Stop|Stopped/);
  await act(async () => {});
});
