// For the tests: robots that answer as told, and what the phone keeps.

import type { RobotIdentity } from '../contract/mobile';
import { ReachError, type Answer, type Credentials, type Reached, type RobotConnection, type Target } from '../native/connection';
import type { Storage } from './robot_list';

export const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
export const OTHER_ID = 'BBBBBBBBBBBBBBBBBBBBBB';
export const SUMMARY = { battery: 82, charging: false, emergencyStop: null, diagnostics: null };

export function identity(changes: Partial<RobotIdentity> = {}): RobotIdentity {
  return { id: ID, name: 'Warehouse 1', contract: 1, auth: true, hub: false, ...changes };
}

export class FakeConnection implements RobotConnection {
  // By address
  readonly robots = new Map<string, Reached>();
  // By address: what a request gets instead of the status
  readonly answers = new Map<string, Answer | ReachError>();
  readonly requested: Target[] = [];
  readonly signedIn: { target: Target; credentials: Credentials; phone: string }[] = [];
  readonly forgotten: [string, Target | null][] = [];

  async identify(address: string): Promise<Reached> {
    const robot = this.robots.get(address);
    if (!robot) {
      throw new ReachError('unreachable', 'Nothing answers there');
    }
    return robot;
  }

  async signIn(target: Target, credentials: Credentials, phone: string): Promise<Answer> {
    this.signedIn.push({ target, credentials, phone });
    const good = 'code' in credentials ? credentials.code === 'good' : credentials.password === 'good';
    return good
      ? { status: 201, body: JSON.stringify({ user: { username: 'ada', role: 'admin' } }) }
      : { status: 401, body: JSON.stringify({ error: 'Wrong username or password' }) };
  }

  async request(target: Target): Promise<Answer> {
    this.requested.push(target);
    const answer = this.answers.get(target.address);
    if (answer instanceof Error) {
      throw answer;
    }
    if (answer) {
      return answer;
    }
    if ((await this.identify(target.address)).identity.id !== target.id) {
      throw new ReachError('unreachable', 'Another robot');
    }
    return { status: 200, body: JSON.stringify(SUMMARY) };
  }

  async forget(id: string, target: Target | null): Promise<void> {
    this.forgotten.push([id, target]);
  }
}

export class FakeStorage implements Storage {
  text: string | null;

  constructor(text: string | null = null) {
    this.text = text;
  }

  read = async () => this.text;
  write = async (text: string) => void (this.text = text);
}
