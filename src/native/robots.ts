// The native module (NativeTassello.ts) as the app uses it.

import type { Discovery, Storage } from '../robots/robot_list';
import { readIdentity, type SavedRobot } from '../robots/robot';
import { ReachError, type ReachProblem, type RobotConnection } from './connection';
import Native from './NativeTassello';

const PROBLEMS: readonly string[] = ['unreachable', 'certificate', 'impostor'] satisfies ReachProblem[];

async function reaching<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string };
    throw code !== undefined && PROBLEMS.includes(code) ? new ReachError(code as ReachProblem, message ?? code) : e;
  }
}

export const connection: RobotConnection = {
  async identify(address) {
    const { identity, fingerprint, trusted } = await reaching(Native.identify(address));
    const read = readIdentity(identity);
    if (!read) {
      throw new ReachError('unreachable', 'What answers there is not a Tassello that knows this app');
    }
    return { identity: read, fingerprint, trusted };
  },
  signIn: ({ id, address, fingerprint }, credentials, phone) =>
    reaching(Native.signIn(id, address, fingerprint, JSON.stringify(credentials), phone)),
  request: ({ id, address, fingerprint }, method, path, body) =>
    reaching(Native.request(id, address, fingerprint, method, path, body ?? null)),
  forget: (id, target) => Native.forget(id, target?.address ?? null, target?.fingerprint ?? null),
};

export const storage: Storage = {
  read: () => Native.readRobots(),
  write: (text) => Native.writeRobots(text),
};

export const discovery: Discovery = (listener) => {
  const subscription = Native.onNearby(({ robots }) => listener([...robots]));
  Native.startDiscovery();
  return () => {
    Native.stopDiscovery();
    subscription.remove();
  };
};

export const openPanels = ({ id, name, addresses, fingerprint }: SavedRobot): void =>
  Native.openPanels(id, name, addresses[0], fingerprint);

// A robot that is not there; null: this app was built without it
export const openDemo: (() => void) | null = Native.hasDemo()
  ? () => Native.openPanels('demo', 'Demo robot', 'demo', null)
  : null;

export const scan = (): Promise<string | null> => Native.scan();

export const phoneName = (): string => Native.phoneName();
