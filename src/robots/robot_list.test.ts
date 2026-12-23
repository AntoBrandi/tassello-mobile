import { robotLink } from '../contract/mobile';
import { ReachError } from '../native/connection';
import { FakeConnection, FakeStorage, ID, identity, OTHER_ID, SUMMARY } from './fakes';
import { readRobots } from './robot';
import { RobotList } from './robot_list';

const HTTP = { identity: identity(), fingerprint: null, trusted: false };
const A = '192.168.1.40:8080';
const B = '10.42.0.1:8080';
const GOOD = { username: 'ada', password: 'good' };

async function listWith(...addresses: string[]) {
  const connection = new FakeConnection();
  const storage = new FakeStorage(
    JSON.stringify([{ id: ID, name: 'Warehouse 1', addresses, fingerprint: null, username: 'ada', hub: false, lastSeen: null }]),
  );
  const list = new RobotList(connection, storage, 'Pixel');
  await list.load();
  return { connection, storage, list, kept: () => readRobots(storage.text) };
}

test('a robot is found, signed in on once, kept and asked how it is', async () => {
  const connection = new FakeConnection();
  const storage = new FakeStorage();
  const list = new RobotList(connection, storage, 'Pixel');
  await list.load();
  connection.robots.set(A, HTTP);
  const found = await list.find(A);
  await expect(list.add(found, { username: 'ada', password: 'bad' })).rejects.toThrow('Wrong username or password');
  await expect(list.add(found, null)).rejects.toThrow('asks to sign in');
  expect(list.snapshot()).toEqual([]);
  await list.add(found, GOOD);
  expect(connection.signedIn[1]).toEqual({
    target: { id: ID, address: A, fingerprint: null },
    credentials: GOOD,
    phone: 'Pixel',
  });
  await list.refresh();
  expect(list.snapshot()[0]).toMatchObject({ state: 'online', summary: SUMMARY, robot: { username: 'ada', addresses: [A] } });
  // No password is kept
  expect(storage.text).toContain(ID);
  expect(storage.text).not.toContain('good');
});

test('a robot of another contract is not added', async () => {
  const { connection, list } = await listWith(A);
  connection.robots.set(B, { ...HTTP, identity: identity({ id: OTHER_ID, contract: 2 }) });
  await expect(list.add(await list.find(B), GOOD)).rejects.toThrow('newer app');
  expect(connection.signedIn).toEqual([]);
});

test('a scanned code: the first address where that robot answers, its certificate vouched for', async () => {
  const connection = new FakeConnection();
  const list = new RobotList(connection, new FakeStorage(), 'Pixel');
  const [first, second, third] = ['https://10.0.0.1:8080', 'https://10.0.0.2:8080', 'https://10.0.0.3:8080'];
  const link = { contract: 1, id: ID, name: 'W', addresses: [first, second, third], fingerprint: 'F', code: 'good' };
  // Nothing at the first, another robot at the second
  connection.robots.set(second, { ...HTTP, identity: identity({ id: OTHER_ID }) });
  await expect(list.findLink(robotLink(link))).rejects.toThrow(ReachError);
  connection.robots.set(third, { identity: identity(), fingerprint: 'F', trusted: false });
  const found = await list.findLink(robotLink(link));
  expect(found).toMatchObject({ address: third, vouched: true, trusted: false, code: 'good' });
  await list.add(found!, { code: 'good' });
  expect(list.snapshot()[0].robot.fingerprint).toBe('F');
  // Another certificate than the code's
  connection.robots.set(third, { identity: identity(), fingerprint: 'G', trusted: false });
  expect(await list.findLink(robotLink(link))).toMatchObject({ vouched: false });
  expect(await list.findLink('https://example.com')).toBeNull();
});

test('a certificate the phone trusts is not kept: it may be renewed', async () => {
  const connection = new FakeConnection();
  const list = new RobotList(connection, new FakeStorage(), 'Pixel');
  connection.robots.set('https://robot.example.com', { identity: identity(), fingerprint: 'F', trusted: true });
  await list.add(await list.find('https://robot.example.com'), GOOD);
  expect(list.snapshot()[0].robot.fingerprint).toBeNull();
});

test('a robot that moved is found at its other addresses, the one that works kept first', async () => {
  const { connection, list, kept } = await listWith(A, B);
  connection.robots.set(B, HTTP);
  await list.refresh();
  expect(list.snapshot()[0]).toMatchObject({ state: 'online', robot: { addresses: [B, A] } });
  expect(kept()[0].addresses).toEqual([B, A]);
  // Asked there first, and only there
  connection.requested.length = 0;
  await list.refresh();
  expect(connection.requested.map(({ address }) => address)).toEqual([B]);
});

test('what is wrong with a robot is told apart', async () => {
  const { connection, list } = await listWith(A, B);
  const stateWith = async (answer: { status: number; body: string } | ReachError) => {
    connection.answers.set(A, answer);
    await list.refresh();
    return list.snapshot()[0].state;
  };
  expect(await stateWith({ status: 401, body: '' })).toBe('signed-out');
  expect(await stateWith({ status: 404, body: '' })).toBe('robot-outdated');
  expect(await stateWith({ status: 502, body: '' })).toBe('offline');
  expect(await stateWith(new ReachError('unreachable', ''))).toBe('offline');
  expect(await stateWith(new ReachError('impostor', ''))).toBe('impostor');
  expect(await stateWith(new ReachError('certificate', ''))).toBe('certificate');
  // The robot itself answers elsewhere
  connection.robots.set(B, HTTP);
  await list.refresh();
  expect(list.snapshot()[0].state).toBe('online');
});

test('an announced address is one more, never one in the clear for a robot over HTTPS', async () => {
  const { list, kept } = await listWith(A);
  const heard = (address: string, id = ID) => list.heard([{ id, name: 'W', address, contract: 1 }]);
  await heard(B);
  await heard(B);
  await heard('10.0.0.9:8080', OTHER_ID);
  expect(kept()[0].addresses).toEqual([A, B]);
  for (let i = 0; i < 20; i++) {
    await heard(`10.0.1.${i}:8080`);
  }
  // However many are announced, the one that worked stays
  expect(kept()[0].addresses).toHaveLength(8);
  expect(kept()[0].addresses.slice(0, 2)).toEqual([A, '10.0.1.19:8080']);
  expect(
    list.unknown([
      { id: OTHER_ID, name: 'O', address: B, contract: 1 },
      { id: ID, name: 'W', address: A, contract: 1 },
    ]),
  ).toHaveLength(1);

  const twice = [B, 'https://10.0.0.7:8080'].map((address) => ({ id: OTHER_ID, name: 'O', address, contract: 1 }));
  expect(list.unknown(twice)).toHaveLength(1);

  const secure = await listWith('https://10.0.0.1:8080');
  await secure.list.heard([{ id: ID, name: 'W', address: B, contract: 1 }]);
  await secure.list.heard([{ id: ID, name: 'W', address: 'https://10.0.0.2:8080', contract: 1 }]);
  expect(secure.kept()[0].addresses).toEqual(['https://10.0.0.1:8080', 'https://10.0.0.2:8080']);
});

test('a robot removed is forgotten, and told if it can be', async () => {
  const { connection, list, kept } = await listWith(A);
  connection.robots.set(A, HTTP);
  await list.refresh();
  await list.remove(ID);
  expect(kept()).toEqual([]);
  expect(connection.forgotten).toEqual([[ID, { id: ID, address: A, fingerprint: null }]]);
  const offline = await listWith(A);
  await offline.list.remove(ID);
  expect(offline.connection.forgotten).toEqual([[ID, null]]);
});

test('a slow robot is not asked twice at once, nor brought back once removed', async () => {
  const { connection, list } = await listWith(A);
  let answer = (_: { status: number; body: string }) => {};
  connection.request = jest.fn(() => new Promise((resolve) => (answer = resolve)));
  const both = [list.refresh(), list.refresh()];
  expect(connection.request).toHaveBeenCalledTimes(1);
  await list.remove(ID);
  answer({ status: 200, body: JSON.stringify(SUMMARY) });
  await Promise.all(both);
  expect(list.snapshot()).toEqual([]);
});
