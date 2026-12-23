import type { RobotSummary } from '../contract/mobile';
import { contractProblem, describe as describeRobot, readIdentity, readRobots, type RobotState, type SavedRobot } from './robot';

const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const robot: SavedRobot = {
  id: ID,
  name: 'R',
  addresses: ['r:8080'],
  fingerprint: null,
  username: 'ada',
  hub: false,
  lastSeen: null,
};
const line = (state: RobotState, summary: Partial<RobotSummary> | null = null, lastSeen: number | null = null) =>
  describeRobot(
    {
      robot: { ...robot, lastSeen },
      state,
      summary: summary && { battery: null, charging: null, emergencyStop: null, diagnostics: null, ...summary },
    },
    (time) => `t${time}`,
  );

test('what matters most of a robot is said first', () => {
  const counts = { errors: 0, warnings: 0, stale: 0 };
  const worst = { name: 'lidar', message: 'Dirty' };
  expect(line('online')).toEqual({ text: 'Online', tone: 'good' });
  expect(line('online', { charging: true })).toEqual({ text: 'Online, charging', tone: 'good' });
  expect(line('online', { diagnostics: { level: 'warning', ...counts, worst } })).toEqual({
    text: 'lidar: Dirty',
    tone: 'attention',
  });
  expect(line('online', { diagnostics: { level: 'stale', ...counts, worst } }).tone).toBe('bad');
  expect(line('online', { emergencyStop: true, diagnostics: { level: 'error', ...counts, worst } }).text).toBe('Emergency stop');
  expect(line('offline').text).toBe('Offline');
  expect(line('offline', null, 5).text).toBe('Offline since t5');
});

test('robots of other contracts are told apart', () => {
  expect([contractProblem(1), contractProblem(2), contractProblem(0)]).toEqual([null, 'app-outdated', 'robot-outdated']);
});

test('what is kept, or answered, is checked', () => {
  expect(readRobots(null)).toEqual([]);
  expect(readRobots('{')).toEqual([]);
  expect(readRobots(JSON.stringify([robot, null, {}, { ...robot, addresses: [] }]))).toEqual([robot]);
  expect(readIdentity('<html>')).toBeNull();
  expect(readIdentity('null')).toBeNull();
  expect(readIdentity(JSON.stringify({ id: 'short', name: 'R', contract: 1 }))).toBeNull();
  expect(readIdentity(JSON.stringify({ id: ID, name: 'R', contract: 1 }))).toEqual({
    id: ID,
    name: 'R',
    contract: 1,
    auth: true,
    hub: false,
  });
});
