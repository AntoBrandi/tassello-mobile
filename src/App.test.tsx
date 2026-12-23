import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { AppState } from 'react-native';

import { App } from './App';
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
  return { connection, list, looking, discovery };
}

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
  const { connection, list, looking, discovery } = setUp();
  connection.robots.set(A, { identity: identity(), fingerprint: null, trusted: false });
  let tree!: ReactTestRenderer;
  await act(async () => void (tree = create(<App list={list} discovery={discovery} />)));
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
  await act(async () => tree.unmount());
  expect(looking.now).toBe(0);
});

test('a certificate nobody vouches for is confirmed before the password is asked', async () => {
  const { connection, list, discovery } = setUp();
  connection.robots.set('https://robot:8080', { identity: identity(), fingerprint: 'abcdefghijkl', trusted: false });
  let tree!: ReactTestRenderer;
  await act(async () => void (tree = create(<App list={list} discovery={discovery} />)));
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
