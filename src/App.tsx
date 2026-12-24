// The app: the list of robots, and adding one. A robot's panels come with what
// runs its code (docs of Tassello, mobile.md).

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, BackHandler, Linking, StatusBar, StyleSheet, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import type { NetworkAccess } from './native/access';
import type { RobotCard, SavedRobot } from './robots/robot';
import type { Discovery, NearbyRobot, RobotList } from './robots/robot_list';
import { AddRobotScreen } from './screens/AddRobotScreen';
import { RobotsScreen } from './screens/RobotsScreen';
import { useTheme } from './screens/theme';

type Place = { at: 'robots' } | { at: 'add'; address: string | null; link: string | null };

export function App({
  list,
  discovery,
  access,
  scan,
  openPanels,
  openDemo = null,
}: {
  list: RobotList;
  discovery: Discovery;
  access: NetworkAccess;
  scan: () => Promise<string | null>;
  openPanels: (robot: SavedRobot) => void;
  // A robot that is not there; null: the app has none
  openDemo?: (() => void) | null;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const cards = useSyncExternalStore(list.subscribe, list.snapshot);
  const [place, setPlace] = useState<Place>({ at: 'robots' });
  const [nearby, setNearby] = useState<readonly NearbyRobot[]>([]);
  // To the phone's networks; null: not known yet
  const [allowed, setAllowed] = useState<boolean | null>(null);

  // A robot's code opened with the app, by the phone's camera for one
  useEffect(() => {
    const follow = (link: string | null | undefined) => link && setPlace({ at: 'add', address: null, link });
    void Linking.getInitialURL().then(follow);
    const subscription = Linking.addEventListener('url', ({ url }) => follow(url));
    return () => subscription.remove();
  }, []);

  // The user may change it in the phone's settings, and come back
  useEffect(() => {
    const check = () => void access.granted().then(setAllowed);
    check();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => subscription.remove();
  }, [access]);

  // Asked, and looked for, while the list is on the screen
  const listed = place.at === 'robots';
  const asking = listed && allowed === true;
  useEffect(() => {
    let stopLooking: (() => void) | null = null;
    const follow = (state: string | null | undefined) => {
      if (asking && state === 'active') {
        list.start();
        stopLooking ??= discovery((robots) => {
          setNearby(robots);
          void list.heard(robots);
        });
      } else {
        list.stop();
        stopLooking?.();
        stopLooking = null;
      }
    };
    follow(AppState.currentState);
    const subscription = AppState.addEventListener('change', follow);
    return () => {
      subscription.remove();
      follow(null);
    };
  }, [list, discovery, asking]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPlace({ at: 'robots' });
      // Leaves the app from the list
      return !listed;
    });
    return () => subscription.remove();
  }, [listed]);

  // Asked when a robot is to be reached, if not before
  const allow = async () => {
    const now = (await access.granted()) || (await access.ask());
    setAllowed(now);
    return now;
  };

  const open = ({ robot, state }: RobotCard) => {
    if (state === 'signed-out' || state === 'certificate') {
      setPlace({ at: 'add', address: robot.addresses[0], link: null });
    } else {
      // Also one not heard of yet: they say what is wrong, and try again
      openPanels(robot);
    }
  };

  const remove = ({ robot }: RobotCard) =>
    Alert.alert(`Remove ${robot.name}?`, 'To add it again, you sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void list.remove(robot.id) },
    ]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={scheme === 'light' ? 'dark-content' : 'light-content'} />
      <SafeAreaView style={[styles.app, { backgroundColor: theme.bg }]}>
        {place.at === 'robots' ? (
          <RobotsScreen
            cards={cards}
            nearby={list.unknown(nearby)}
            onAllow={allowed === false ? () => void allow() : null}
            onOpen={open}
            onRemove={remove}
            onAdd={() => setPlace({ at: 'add', address: null, link: null })}
            onDemo={openDemo}
            onAddNearby={({ address }) => setPlace({ at: 'add', address, link: null })}
          />
        ) : (
          <AddRobotScreen
            key={place.link}
            list={list}
            address={place.address}
            link={place.link}
            allow={allow}
            scan={scan}
            onDemo={openDemo}
            onDone={() => setPlace({ at: 'robots' })}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ app: { flex: 1 } });
