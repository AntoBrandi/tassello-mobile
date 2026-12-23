// The robots of the phone: kept, added, and asked how they are while their list
// is on the screen. The screens read it with useSyncExternalStore.

import { parseRobotLink, type RobotSummary } from '../contract/mobile';
import { ReachError, type Credentials, type Reached, type RobotConnection, type Target } from '../native/connection';
import { isEncrypted } from './address';
import { contractProblem, readRobots, type RobotCard, type RobotState, type SavedRobot } from './robot';

const REFRESH_MS = 3000;
// Where a robot was: its address changes as networks do
const MAX_ADDRESSES = 8;

// A few short texts, kept by the phone
export interface Storage {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

// A robot announced on the phone's network
export interface NearbyRobot {
  id: string;
  name: string;
  address: string;
  contract: number;
}

// Calls back with all those announced, each time that changes, until the
// function it returns is called
export type Discovery = (listener: (nearby: NearbyRobot[]) => void) => () => void;

// A robot about to be added
export interface Candidate extends Reached {
  address: string;
  // Its certificate is the one the code says
  vouched: boolean;
  // Of a scanned code: signs in by itself
  code: string | null;
}

interface Found {
  state: RobotState;
  summary: RobotSummary | null;
  // Where it answered; null: nowhere
  address: string | null;
}

export class RobotList {
  private readonly connection: RobotConnection;
  private readonly storage: Storage;
  private readonly phone: string;
  private readonly listeners = new Set<() => void>();
  private cards: readonly RobotCard[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  // The robots being asked: a slow one is not asked twice at once
  private readonly asking = new Map<string, Promise<void>>();

  // phone: the name robots list this phone by
  constructor(connection: RobotConnection, storage: Storage, phone: string) {
    this.connection = connection;
    this.storage = storage;
    this.phone = phone;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): readonly RobotCard[] => this.cards;

  async load(): Promise<void> {
    const robots = readRobots(await this.storage.read().catch(() => null));
    this.change(robots.map((robot) => ({ robot, state: 'checking', summary: null })));
  }

  // Asks them every REFRESH_MS, until stop
  start(): void {
    if (!this.timer) {
      this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
      void this.refresh();
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      // When each was last seen
      void this.save();
    }
  }

  async refresh(): Promise<void> {
    await Promise.all(this.cards.map(({ robot }) => this.ask(robot.id)));
  }

  // ── Adding ──

  // Which robot answers at the address
  async find(address: string): Promise<Candidate> {
    return { ...(await this.connection.identify(address)), address, vouched: false, code: null };
  }

  // The robot of a scanned code, at the first of its addresses it answers at;
  // null: the code is not a robot's
  async findLink(text: string): Promise<Candidate | null> {
    const link = parseRobotLink(text);
    if (!link) {
      return null;
    }
    let problem: unknown = null;
    for (const address of link.addresses) {
      try {
        const reached = await this.connection.identify(address);
        // Another network's robot has the same address
        if (reached.identity.id === link.id) {
          const vouched = link.fingerprint !== null && reached.fingerprint === link.fingerprint;
          return { ...reached, address, vouched, code: link.code };
        }
      } catch (e) {
        problem ??= e;
      }
    }
    throw problem ?? new ReachError('unreachable', `${link.name} answers at none of its addresses`);
  }

  // credentials: null for a robot that asks nobody to sign in. Throws what the
  // robot answers if it refuses.
  async add(candidate: Candidate, credentials: Credentials | null): Promise<void> {
    const { identity, address } = candidate;
    const problem = contractProblem(identity.contract);
    if (problem) {
      throw new Error(problem === 'app-outdated' ? 'This robot needs a newer app' : 'This robot needs a newer Tassello');
    }
    // One the phone trusts may be renewed: another then, as good
    const fingerprint = candidate.trusted ? null : candidate.fingerprint;
    let username: string | null = null;
    if (identity.auth) {
      if (!credentials) {
        throw new Error('This robot asks to sign in');
      }
      const answer = await this.connection.signIn({ id: identity.id, address, fingerprint }, credentials, this.phone);
      const body = parse(answer.body) as { error?: string; user?: { username: string } } | null;
      if (answer.status !== 201 || !body?.user) {
        throw new Error(body?.error ?? `The robot answered ${answer.status}`);
      }
      username = body.user.username;
    }
    const known = this.card(identity.id)?.robot;
    const robot: SavedRobot = {
      id: identity.id,
      name: identity.name,
      addresses: withAddress(known?.addresses ?? [], address),
      fingerprint,
      username,
      hub: identity.hub,
      lastSeen: Date.now(),
    };
    const card: RobotCard = { robot, state: 'online', summary: null };
    this.change(known ? this.cards.map((each) => (each.robot.id === robot.id ? card : each)) : [...this.cards, card]);
    await this.save();
    void this.ask(robot.id);
  }

  async remove(id: string): Promise<void> {
    const card = this.card(id);
    if (!card) {
      return;
    }
    this.change(this.cards.filter((each) => each !== card));
    await this.save();
    const { addresses, fingerprint } = card.robot;
    await this.connection.forget(id, card.state === 'online' ? { id, address: addresses[0], fingerprint } : null);
  }

  // Announced on the network: one of the phone's may have a new address there.
  // Anyone can announce it: one reached over HTTPS so far is not looked for in
  // the clear.
  async heard(nearby: readonly NearbyRobot[]): Promise<void> {
    let news = false;
    for (const { id, address } of nearby) {
      const card = this.card(id);
      const [last, ...others] = card?.robot.addresses ?? [];
      if (card && address !== last && !others.includes(address) && (isEncrypted(address) || !isEncrypted(last))) {
        news = true;
        this.update(id, { robot: { ...card.robot, addresses: [last, ...withAddress(others, address)].slice(0, MAX_ADDRESSES) } });
      }
    }
    if (news) {
      await this.save();
    }
  }

  // Those announced that the phone does not have, each once: one on two networks
  // is announced on both
  unknown(nearby: readonly NearbyRobot[]): NearbyRobot[] {
    return nearby.filter(({ id }, i) => !this.card(id) && nearby.findIndex((other) => other.id === id) === i);
  }

  // ── Asking ──

  private ask(id: string): Promise<void> {
    const asked = this.asking.get(id) ?? this.askNow(id).finally(() => this.asking.delete(id));
    this.asking.set(id, asked);
    return asked;
  }

  private async askNow(id: string): Promise<void> {
    const robot = this.card(id)?.robot;
    if (!robot) {
      return;
    }
    const { state, summary, address } = await this.reach(robot);
    const card = this.card(id);
    // Removed meanwhile
    if (!card) {
      return;
    }
    const now = card.robot;
    const moved = address !== null && now.addresses[0] !== address;
    const addresses = moved ? withAddress(now.addresses, address) : now.addresses;
    this.update(id, { state, summary, robot: { ...now, addresses, lastSeen: address === null ? now.lastSeen : Date.now() } });
    // When it was last seen, once it no longer is
    if (moved || (card.state === 'online' && state !== 'online')) {
      await this.save();
    }
  }

  // Where it answered last, else at all the others at once
  private async reach(robot: SavedRobot): Promise<Found> {
    const [last, ...others] = robot.addresses;
    const there = await this.reachAt(robot, last);
    if (there.address !== null) {
      return there;
    }
    const elsewhere = await Promise.all(others.map((address) => this.reachAt(robot, address)));
    const all = [there, ...elsewhere];
    // What is wrong there, unless it answers elsewhere
    return all.find(({ address }) => address !== null) ?? all.find(({ state }) => state !== 'offline') ?? there;
  }

  private async reachAt({ id, fingerprint }: SavedRobot, address: string): Promise<Found> {
    const target: Target = { id, address, fingerprint };
    try {
      const { status, body } = await this.connection.request(target, 'GET', '/api/status');
      switch (status) {
        case 200:
          return { state: 'online', summary: parse(body) as RobotSummary | null, address };
        case 401:
        case 403:
          return { state: 'signed-out', summary: null, address };
        case 404:
          return { state: 'robot-outdated', summary: null, address };
        default:
          return { state: 'offline', summary: null, address: null };
      }
    } catch (e) {
      const problem = e instanceof ReachError ? e.problem : 'unreachable';
      return { state: problem === 'unreachable' ? 'offline' : problem, summary: null, address: null };
    }
  }

  // ── Keeping ──

  private card(id: string): RobotCard | undefined {
    return this.cards.find(({ robot }) => robot.id === id);
  }

  private update(id: string, changes: Partial<RobotCard>): void {
    this.change(this.cards.map((card) => (card.robot.id === id ? { ...card, ...changes } : card)));
  }

  private change(cards: readonly RobotCard[]): void {
    this.cards = cards;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private save(): Promise<void> {
    return this.storage.write(JSON.stringify(this.cards.map(({ robot }) => robot)));
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// First, where it was there or not
function withAddress(addresses: readonly string[], address: string): string[] {
  return [address, ...addresses.filter((each) => each !== address)].slice(0, MAX_ADDRESSES);
}
