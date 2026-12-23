// The app: the list of robots, and adding one. A robot's panels come with what
// runs its code (docs of Tassello, mobile.md).

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, BackHandler, StatusBar, StyleSheet, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import type { RobotCard } from './robots/robot';
import type { Discovery, NearbyRobot, RobotList } from './robots/robot_list';
import { AddRobotScreen } from './screens/AddRobotScreen';
import { RobotsScreen } from './screens/RobotsScreen';
import { useTheme } from './screens/theme';

type Place = { at: 'robots' } | { at: 'add'; address: string | null; link: string | null };

export function App({ list, discovery }: { list: RobotList; discovery: Discovery }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const cards = useSyncExternalStore(list.subscribe, list.snapshot);
  const [place, setPlace] = useState<Place>({ at: 'robots' });
  const [nearby, setNearby] = useState<readonly NearbyRobot[]>([]);

  // Asked, and looked for, while the list is on the screen
  const listed = place.at === 'robots';
  useEffect(() => {
    let stopLooking: (() => void) | null = null;
    const follow = (state: string | null | undefined) => {
      if (listed && state === 'active') {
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
  }, [list, discovery, listed]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPlace({ at: 'robots' });
      // Leaves the app from the list
      return !listed;
    });
    return () => subscription.remove();
  }, [listed]);

  const open = ({ robot, state }: RobotCard) => {
    if (state === 'signed-out' || state === 'certificate') {
      setPlace({ at: 'add', address: robot.addresses[0], link: null });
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
            onOpen={open}
            onRemove={remove}
            onAdd={() => setPlace({ at: 'add', address: null, link: null })}
            onAddNearby={({ address }) => setPlace({ at: 'add', address, link: null })}
          />
        ) : (
          <AddRobotScreen list={list} address={place.address} link={place.link} onDone={() => setPlace({ at: 'robots' })} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ app: { flex: 1 } });
