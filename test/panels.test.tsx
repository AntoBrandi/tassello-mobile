// The panels a real Tassello gives phones, used: npm run test:robot, with ROS 2
// sourced and Tassello built

import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { act } from 'react-test-renderer';

import { OpenedRobot } from './opened_robot';
import { TestRobots } from './tassello';

jest.setTimeout(30_000);

const ADDRESS = 'localhost:18097';
const robots = new TestRobots();
const robot = new OpenedRobot(ADDRESS);
const tree = path.join(robots.dir, 'tree.xml');

beforeAll(async () => {
  const panels = path.join(robots.dir, 'warehouse', 'panels');
  cpSync(path.join(__dirname, 'panels'), panels, { recursive: true });
  writeFileSync(tree, '<root BTCPP_format="4">\n  <BehaviorTree ID="Dock"/>\n</root>\n');
  const editor = { id: 'e', type: 'behavior-tree-editor', x: 0, y: 0, w: 6, h: 8, title: '', config: { tree } };
  writeFileSync(path.join(panels, 'tree.json'), JSON.stringify({ id: 'tree', name: 'Tree', statusBar: [], widgets: [editor] }));
  const wheels = path.join(__dirname, 'wheels');
  robots.build(wheels);
  await robots.start('warehouse', ADDRESS, ['--plugin', wheels]);
  await robot.open();
}, 60_000);

afterAll(async () => {
  await robot.close();
  await robots.stop();
}, 20_000);

test('the panels, with the status bar, a plugin’s widgets, and those only the page has', async () => {
  await robot.shows(/^warehouse$/);
  await robot.shows(/^Second$/);
  await robot.shows(/^CPU \d+%/);
  await robot.shows(/^ROS_DOMAIN_ID \d+/);
  await robot.shows(/^Four wheels$/);
  await robot.shows(/^Gauge of \/wheels: /);
  await robot.shows(/^This widget failed: no wheels$/);
  await robot.shows(/^other\.thing: only in the browser/);
  await robot.press('other.thing: only in the browser. Open it there');
  expect(robot.pages).toEqual([`http://${ADDRESS}/#/demo`]);
});

test('a command is asked about, run, and its outcome told', async () => {
  await robot.press('Ask first');
  await robot.shows(/^Run "Ask first"\?$/);
  await robot.shows(/^echo asked; exit 3$/);
  await robot.press('Cancel');
  expect(robot.screen().join()).not.toContain('Run "Ask first"?');
  await robot.press('Ask first');
  await robot.press('Run');
  await robot.shows(/^✗ Exit code 3$/);
  await robot.press('Empty');
  await robot.shows(/^"Empty" has no command/);
  await robot.press('Count');
  await robot.shows(/line 1\nline 2\nline 3/);
  await robot.shows(/^✓ Done$/);
});

test('the speedometer follows the robot’s commands, on a scale the plugin set', async () => {
  await robot.layOut(
    robot.find((props) => props.onLayout && /m\/s$/.test(props.accessibilityLabel ?? '')),
    200,
    172,
  );
  await robot.shows(/^0\.8$/);
  await robot.press('Drive');
  await robot.shows(/^0\.50 m\/s$/);
  await robot.shows(/^ω 0\.25 rad\/s\s+\/cmd_vel$/);
  await robot.press('Drive');
  await robot.press('Stop');
  await robot.gone(/^Running/);
  // No longer commanded: taken as stopped
  await robot.shows(/^0\.00 m\/s$/);
});

test('a terminal is typed in, its program ends and starts again', async () => {
  await robot.layOut(
    robot.find((props) => props.onLayout && props.accessibilityLabel === 'The terminal’s screen'),
    360,
    240,
  );
  await robot.press('Show the keyboard');
  const field = () => robot.find((props) => props.onChangeText && props.accessibilityLabel === 'Typed in the terminal');
  // Its command waits for a number, and ends with it
  await robot.wait(500);
  await act(async () => field().props.onChangeText(`${field().props.value}3\n`));
  await robot.shows(/^Exited with code 3$/);
  await robot.press('Start again');
  await robot.gone(/^Exited with code/);
  await robot.press('Back in the panel');
});

test('a behavior tree is edited and saved; leaving before is asked about', async () => {
  await robot.press('Tree');
  await robot.shows(/^1 problem$/);
  await robot.press('Add a node');
  await robot.shows(/^Add to BehaviorTree “Dock”$/);
  const search = robot.find((props) => props.onChangeText && props.placeholder === 'Search the nodes');
  await act(async () => search.props.onChangeText('alwayssuccess'));
  await robot.press('AlwaysSuccess');
  await robot.shows(/^tree\.xml · changed$/);
  await robot.gone(/^1 problem$/);

  await robot.press('Back to the robots');
  await robot.shows(/^Leave without saving\?$/);
  await robot.press('Cancel');
  expect(robot.left).toBe(0);
  await robot.press('Save');
  await robot.shows(/^tree\.xml · saved$/);
  expect(readFileSync(tree, 'utf8')).toBe(
    '<root BTCPP_format="4">\n  <BehaviorTree ID="Dock">\n    <AlwaysSuccess/>\n  </BehaviorTree>\n</root>\n',
  );
  await robot.press('Back to the robots');
  expect(robot.left).toBe(1);
  await robot.press('Demo');
});

test('another panel, then the first again; a connection lost and found', async () => {
  await robot.press('Second');
  await robot.shows(/^This panel is empty$/);
  await robot.press('Demo');
  await robot.shows(/^Gauge of/);
  const before = robot.sockets.length;
  await act(async () => robot.sockets.forEach((socket) => socket.close()));
  await robot.shows(/^Connection lost$/);
  await robot.gone(/^(Connection lost|Connecting…)$/);
  expect(robot.sockets.length).toBeGreaterThan(before);
});

test('a phone the robot forgets is told so', async () => {
  const target = { id: robot.id, address: ADDRESS, fingerprint: null };
  const answer = await robot.connection.request(target, 'DELETE', '/api/auth/devices/self');
  expect(answer.status).toBe(204);
  await robot.shows(/no longer knows this phone/);
});
