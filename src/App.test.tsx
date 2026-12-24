import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, Linking } from 'react-native';

import { App } from './App';
import { robotLink } from './contract/mobile';
import { FakeConnection, FakeStorage, identity } from './robots/fakes';
import { RobotList, type NearbyRobot } from './robots/robot_list';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const A = '192.168.1.40:8080';

function setUp() {
  AppState.currentState = 'active';
  const connection = new FakeConnection();
  const list = new RobotList(connection, new FakeStorage(), 'Pixel');
  const looking = { announce: (_: NearbyRobot[]) => {}, now: 0 };
  const discovery = (listener: (nearby: NearbyRobot[]) => void) => {
    looking.announce = listener;
    looking.now++;
    return () => void looking.now--;
  };
  const access = { allowed: true, granted: async () => access.allowed, ask: async () => (access.allowed = true) };
  const openPanels = jest.fn();
  const scan = jest.fn(async (): Promise<string | null> => null);
  return { connection, list, looking, discovery, access, scan, openPanels };
}

const LINK = robotLink({ contract: 1, id: identity().id, name: 'Warehouse 1', addresses: [A], fingerprint: null, code: 'good' });

const texts = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
// What a screen reader would press
const labelled = (tree: ReactTestRenderer, label: string | RegExp): ReactTestInstance =>
  tree.root.findAll(
    ({ props }) =>
      typeof props.accessibilityLabel === 'string' &&
      (typeof label === 'string' ? props.accessibilityLabel === label : label.test(props.accessibilityLabel)) &&
      (props.onPress || props.onChangeText),
  )[0];

test('a robot nearby is added with a password, and listed with how it is', async () => {
  const { connection, list, looking, discovery, access, scan, openPanels } = setUp();
  connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  let tree!: ReactTestRenderer;
  await act(
    async () =>
      void (tree = create(<App list={list} discovery={discovery} access={access} scan={scan} openPanels={openPanels} />)),
  );
  expect(texts(tree)).toContain('No robots yet');
  expect(looking.now).toBe(1);

  await act(async () => looking.announce([{ id: identity().id, name: 'Warehouse 1', address: A, contract: 1 }]));
  expect(texts(tree)).toContain('Nearby, not added yet');
  // The first Add is the page's, the other the robot's
  const adds = tree.root.findAll(({ props }) => props.accessibilityLabel === 'Add' && props.onPress && props.quiet === undefined);
  await act(async () => adds[adds.length - 1].props.onPress());
  // Not looked for meanwhile
  expect(looking.now).toBe(0);
  expect(texts(tree)).toContain('Not encrypted');

  await act(async () => labelled(tree, 'Username').props.onChangeText('ada'));
  await act(async () => labelled(tree, 'Password').props.onChangeText('bad'));
  await act(async () => labelled(tree, 'Sign in').props.onPress());
  expect(texts(tree)).toContain('Wrong username or password');
  await act(async () => labelled(tree, 'Password').props.onChangeText('good'));
  await act(async () => labelled(tree, 'Sign in').props.onPress());
  expect(labelled(tree, /^Warehouse 1/).props.accessibilityLabel).toBe('Warehouse 1, Online, battery 82%');
  expect(texts(tree)).not.toContain('Nearby, not added yet');
  await act(async () => labelled(tree, /^Warehouse 1/).props.onPress());
  expect(openPanels.mock.calls[0][0]).toMatchObject({ id: identity().id, addresses: [A] });
  await act(async () => tree.unmount());
  expect(looking.now).toBe(0);
});

test('who has no robot may try the demo one', async () => {
  const { list, discovery, access, scan, openPanels } = setUp();
  const openDemo = jest.fn();
  let tree!: ReactTestRenderer;
  const show = (demo: (() => void) | null) =>
    act(
      async () =>
        void (tree = create(
          <App list={list} discovery={discovery} access={access} scan={scan} openPanels={openPanels} openDemo={demo} />,
        )),
    );
  await show(openDemo);
  await act(async () => labelled(tree, 'Try a demo robot').props.onPress());
  await act(async () => labelled(tree, 'Add').props.onPress());
  await act(async () => labelled(tree, 'Try a demo robot').props.onPress());
  expect(openDemo).toHaveBeenCalledTimes(2);
  await act(async () => tree.unmount());
  // An app built without it
  await show(null);
  expect(labelled(tree, 'Try a demo robot')).toBeUndefined();
  await act(async () => tree.unmount());
});

test('a certificate nobody vouches for is confirmed before the password is asked', async () => {
  const { connection, list, discovery, access, scan, openPanels } = setUp();
  connection.robots.set('https://robot:8080', { identity: identity(), fingerprint: 'abcdefghijkl', trusted: false });
  let tree!: ReactTestRenderer;
  await act(
    async () =>
      void (tree = create(<App list={list} discovery={discovery} access={access} scan={scan} openPanels={openPanels} />)),
  );
  await act(async () => labelled(tree, 'Add').props.onPress());
  await act(async () => labelled(tree, 'Address').props.onChangeText('two words'));
  await act(async () => labelled(tree, 'Continue').props.onPress());
  expect(texts(tree)).toContain('That is not an address');
  await act(async () => labelled(tree, 'Address').props.onChangeText('https://robot:8080'));
  await act(async () => labelled(tree, 'Continue').props.onPress());
  expect(texts(tree)).toContain('abcd efgh ijkl');
  expect(labelled(tree, 'Password')).toBeUndefined();
  await act(async () => labelled(tree, 'It is this robot’s').props.onPress());
  expect(labelled(tree, 'Password')).toBeDefined();
  expect(texts(tree)).not.toContain('Not encrypted');
  await act(async () => tree.unmount());
});

test('nothing is reached before the phone is allowed to', async () => {
  const { connection, list, looking, discovery, access, scan, openPanels } = setUp();
  access.allowed = false;
  connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  await list.add(await list.find(A), { username: 'ada', password: 'good' });
  await list.refresh();
  connection.requested.length = 0;
  let tree!: ReactTestRenderer;
  await act(
    async () =>
      void (tree = create(<App list={list} discovery={discovery} access={access} scan={scan} openPanels={openPanels} />)),
  );
  expect(texts(tree)).toContain('permission to reach devices');
  expect([looking.now, connection.requested.length]).toEqual([0, 0]);
  await act(async () => labelled(tree, 'Allow').props.onPress());
  expect(texts(tree)).not.toContain('permission to reach devices');
  expect([looking.now, connection.requested.length]).toEqual([1, 1]);
  await act(async () => tree.unmount());
});

test('a code scanned in the app adds its robot; one opened from outside asks first', async () => {
  const { connection, list, discovery, access, scan, openPanels } = setUp();
  connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  let tree!: ReactTestRenderer;
  await act(
    async () =>
      void (tree = create(<App list={list} discovery={discovery} access={access} scan={scan} openPanels={openPanels} />)),
  );
  await act(async () => labelled(tree, 'Add').props.onPress());
  // Nothing scanned: still there
  await act(async () => labelled(tree, 'Scan its code').props.onPress());
  expect(labelled(tree, 'Address')).toBeDefined();
  scan.mockResolvedValue(LINK);
  await act(async () => labelled(tree, 'Scan its code').props.onPress());
  expect(connection.signedIn.map(({ credentials }) => credentials)).toEqual([{ code: 'good' }]);
  expect(labelled(tree, /^Warehouse 1/)).toBeDefined();
  await act(async () => tree.unmount());

  const other = setUp();
  other.connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValueOnce(LINK);
  await act(
    async () =>
      void (tree = create(
        <App
          list={other.list}
          discovery={other.discovery}
          access={other.access}
          scan={other.scan}
          openPanels={other.openPanels}
        />,
      )),
  );
  expect(texts(tree)).toContain('At 192.168.1.40:8080');
  expect(other.connection.signedIn).toEqual([]);
  await act(async () => labelled(tree, 'Add this robot').props.onPress());
  expect(other.connection.signedIn).toHaveLength(1);
  expect(labelled(tree, /^Warehouse 1/)).toBeDefined();
  await act(async () => tree.unmount());
});

test('an address typed before the phone’s networks are allowed: they are asked for first', async () => {
  const { connection, list, discovery, access, scan, openPanels } = setUp();
  connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  access.allowed = false;
  const answers = [false, true];
  const ask = jest.fn(async () => (access.allowed = answers.shift()!));
  let tree!: ReactTestRenderer;
  await act(
    async () =>
      void (tree = create(
        <App
          list={list}
          discovery={discovery}
          access={{ ...access, granted: async () => access.allowed, ask }}
          scan={scan}
          openPanels={openPanels}
        />,
      )),
  );
  await act(async () => labelled(tree, 'Add').props.onPress());
  await act(async () => labelled(tree, 'Address').props.onChangeText('192.168.1.99:8080'));
  await act(async () => labelled(tree, 'Continue').props.onPress());
  expect(texts(tree)).toContain('allow it in the phone’s settings');
  await act(async () => labelled(tree, 'Address').props.onChangeText(A));
  await act(async () => labelled(tree, 'Continue').props.onPress());
  expect(ask).toHaveBeenCalledTimes(2);
  expect(labelled(tree, 'Username')).toBeDefined();
  await act(async () => tree.unmount());
});
