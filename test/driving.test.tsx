// A robot driven, seen and sent somewhere from a phone: the robot is robot.py,
// its Tassello a real one, the drawings Skia's

import { cpSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { OpenedRobot } from './opened_robot';
import { shoot, SkiaPictureView, type Shot } from './skia';
import { TestRobots, until } from './tassello';

jest.setTimeout(30_000);

const ADDRESS = 'localhost:18098';
// Of its own: another test commands velocities too
const robots = new TestRobots(1);
const robot = new OpenedRobot(ADDRESS);
let told: string[] = [];

const CAMERA = { width: 360, height: 210 };
const MAP = { width: 360, height: 330 };

beforeAll(async () => {
  cpSync(path.join(__dirname, 'driving'), path.join(robots.dir, 'picker', 'panels'), { recursive: true });
  told = robots.simulate();
  await robots.start('picker', ADDRESS);
  await robot.open();
}, 60_000);

afterAll(async () => {
  await robot.close();
  await robots.stop();
}, 20_000);

// The views Skia draws, the camera's then the map's
const views = () => robot.findAll((props, type) => type === SkiaPictureView && Boolean(props.onLayout));
function shot(view: number, { width, height }: typeof MAP, name: string): Shot {
  const taken = shoot(views()[view].props.picture, width, height);
  if (process.env.SHOTS) {
    writeFileSync(path.join(process.env.SHOTS, `${name}.png`), taken.png);
  }
  return taken;
}
// The robot says it within a moment
const says = (what: RegExp) => until(String(what), async () => told.find((line) => what.test(line)) ?? null, 3000);

test('the camera is seen, as large as its view', async () => {
  await robot.shows(/^picker$/);
  await until('the views', async () => (views().length === 2 ? true : null));
  await robot.layOut(views()[0], CAMERA.width, CAMERA.height);
  await robot.shows(/^640×360 · \d+\.\d fps$/);
  const seen = shot(0, CAMERA, 'camera');
  // The picture is wider than its place: a band of nothing above it, the
  // floor below the walls
  expect(seen.at(180, 1)).toBe('#000000');
  expect(seen.at(180, 200)).not.toBe('#000000');
});

test('the map is drawn, with the robot where it is', async () => {
  await robot.shows(/^x -1\.80 {2}y -0\.20 {2}θ 0°$/);
  // Phones may lay it out after the map has come
  await robot.layOut(views()[1], MAP.width, MAP.height);
  await robot.wait(500);
  const seen = shot(1, MAP, 'map');
  // From wall to wall across the view, nothing beyond them
  const free = seen.at(180, 120);
  expect([seen.at(30, 165), seen.at(330, 165)]).toEqual([free, free]);
  expect(seen.at(2, 60)).not.toBe(free);
});

test('it drives while the pad is held, and stops when let go', async () => {
  await robot.layOut(
    robot.find((props) => props.onLayout && props.children?.[1]?.props?.children === 'x · z'),
    340,
    222,
  );
  const pad = 'Joystick x · z';
  await robot.touch(pad, 'Down', { id: 1, x: 100, y: 100 });
  expect(told.filter((line) => /^drive/.test(line))).toEqual([]);
  await robot.touch(pad, 'Move', { id: 1, x: 100, y: 0 });
  await says(/^drive 0\.800 0\.000 0\.000$/);
  await robot.shows(/^x 0\.800 {2}z -?0\.000 {2}\/cmd_vel$/);
  await robot.wait(1000);
  // Another finger does not take it over
  await robot.touch(pad, 'Down', { id: 2, x: 0, y: 100 });
  expect(told).not.toContain('stop');
  await robot.touch(pad, 'Up', { id: 1, x: 100, y: 0 });
  await says(/^stop$/);
  await robot.gone(/^x -1\.80 /);
});

test('a finger taken by the system stops it too', async () => {
  told.length = 0;
  await robot.touch('Joystick x · z', 'Down', { id: 3, x: 0, y: 100 });
  await says(/^drive 0\.000 0\.000 1\.000$/);
  await robot.touch('Joystick x · z', 'Cancel', { id: 3, x: 0, y: 100 });
  await says(/^stop$/);
});

test('a goal is where the finger was, facing where it went', async () => {
  told.length = 0;
  await robot.press('Send a navigation goal');
  await robot.shows(/^Press where the robot should go/);
  const [x, y] = [180, 165];
  await robot.touch('Map', 'Down', { id: 4, x, y });
  await robot.touch('Map', 'Move', { id: 4, x, y: y - 60 });
  await robot.touch('Map', 'Up', { id: 4, x, y: y - 60 });
  // The middle of the map, facing up it
  await says(/^goal map -?0\.0\d -?0\.0\d 1\.57$/);
  await robot.shows(/^Goal sent: x -?0\.0\d {2}y -?0\.0\d {2}θ 90°$/);
  await robot.gone(/^Press where/);
  await robot.wait(700);
  shot(1, MAP, 'goal');
});

test('two fingers zoom the map, one moves it, and it is fitted again', async () => {
  await robot.touch('Map', 'Down', { id: 5, x: 150, y: 165 });
  await robot.touch('Map', 'Down', { id: 6, x: 210, y: 165 });
  await robot.touch('Map', 'Move', { id: 5, x: 60, y: 165 }, { id: 6, x: 300, y: 165 });
  await robot.touch('Map', 'Up', { id: 5, x: 60, y: 165 }, { id: 6, x: 300, y: 165 });
  await robot.press('Follow the robot');
  await robot.wait(300);
  shot(1, MAP, 'zoomed');
  told.length = 0;
  await robot.press('Set the pose estimate');
  await robot.touch('Map', 'Down', { id: 7, x: 180, y: 165 });
  await robot.touch('Map', 'Up', { id: 7, x: 180, y: 165 });
  await says(/^pose map /);
  await robot.press('Fit the map');
  await robot.press('Send a navigation goal');
  await robot.touch('Map', 'Down', { id: 8, x: 180, y: 165 });
  await robot.touch('Map', 'Up', { id: 8, x: 180, y: 165 });
  await says(/^goal map -?0\.0\d -?0\.0\d 0\.00$/);
});
