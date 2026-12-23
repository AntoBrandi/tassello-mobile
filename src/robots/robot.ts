// A robot the phone keeps, and how it is.

import { MOBILE_CONTRACT, ROBOT_ID_PATTERN, type RobotIdentity, type RobotSummary } from '../contract/mobile';

// The contracts this app speaks: the current one, and the one before
const OLDEST_CONTRACT = Math.max(1, MOBILE_CONTRACT - 1);

export interface SavedRobot {
  // RobotIdentity's
  id: string;
  name: string;
  // The one that worked last first
  addresses: string[];
  // Of the certificate confirmed; null: HTTP, or one the phone trusts
  fingerprint: string | null;
  // Who the phone acts as; null: the robot asks nobody to sign in
  username: string | null;
  // A hub (tassello --hub)
  hub: boolean;
  // Date.now() of its last answer
  lastSeen: number | null;
}

export type RobotState =
  // Not asked yet
  | 'checking'
  | 'online'
  | 'offline'
  // Its key ended: removed there, or the password changed
  | 'signed-out'
  // Another robot, or something in between, answers in its name
  | 'impostor'
  | 'certificate'
  // Its Tassello, or this app, is too old for the other
  | 'robot-outdated'
  | 'app-outdated';

export interface RobotCard {
  robot: SavedRobot;
  state: RobotState;
  // null: not known
  summary: RobotSummary | null;
}

// null: this app speaks it
export function contractProblem(contract: number): 'robot-outdated' | 'app-outdated' | null {
  return contract > MOBILE_CONTRACT ? 'app-outdated' : contract < OLDEST_CONTRACT ? 'robot-outdated' : null;
}

// What GET /api/identity answered; null if it is no such thing
export function readIdentity(text: string): RobotIdentity | null {
  try {
    const { id, name, contract, auth, hub } = JSON.parse(text) as Partial<RobotIdentity>;
    return typeof id === 'string' && ROBOT_ID_PATTERN.test(id) && typeof name === 'string' && typeof contract === 'number'
      ? { id, name, contract, auth: auth !== false, hub: hub === true }
      : null;
  } catch {
    return null;
  }
}

export function readRobots(text: string | null): SavedRobot[] {
  let list: unknown;
  try {
    list = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  return (Array.isArray(list) ? list : []).filter((value: Partial<SavedRobot> | null): value is SavedRobot =>
    Boolean(
      value &&
        typeof value.id === 'string' &&
        typeof value.name === 'string' &&
        Array.isArray(value.addresses) &&
        value.addresses.length > 0,
    ),
  );
}

export type Tone = 'good' | 'attention' | 'bad' | 'muted';

// The line under a robot's name, what matters most first
export function describe({ robot, state, summary }: RobotCard, clock: (time: number) => string): { text: string; tone: Tone } {
  switch (state) {
    case 'checking':
      return { text: 'Connecting…', tone: 'muted' };
    case 'offline':
      return { text: robot.lastSeen === null ? 'Offline' : `Offline since ${clock(robot.lastSeen)}`, tone: 'muted' };
    case 'signed-out':
      return { text: 'Signed out: tap to sign in', tone: 'attention' };
    case 'impostor':
      return { text: 'Not the robot you added', tone: 'bad' };
    case 'certificate':
      return { text: 'Its certificate changed', tone: 'bad' };
    case 'robot-outdated':
      return { text: 'Update Tassello on the robot', tone: 'attention' };
    case 'app-outdated':
      return { text: 'Update this app', tone: 'attention' };
    case 'online':
  }
  if (summary?.emergencyStop) {
    return { text: 'Emergency stop', tone: 'bad' };
  }
  const diagnostics = summary?.diagnostics;
  if (diagnostics?.worst && diagnostics.level !== 'warning') {
    return { text: `${diagnostics.worst.name}: ${diagnostics.worst.message}`, tone: 'bad' };
  }
  if (diagnostics?.worst) {
    return { text: `${diagnostics.worst.name}: ${diagnostics.worst.message}`, tone: 'attention' };
  }
  return { text: summary?.charging ? 'Online, charging' : 'Online', tone: 'good' };
}
