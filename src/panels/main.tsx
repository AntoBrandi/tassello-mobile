// A robot's panels, in the engine of its own: what the robot gives phones draws
// them, this only runs it

import * as skia from '@shopify/react-native-skia';
import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { ActivityIndicator, Pressable, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import * as gestures from 'react-native-gesture-handler';

import Robot from '../native/NativeRobot';
import { useTheme } from '../screens/theme';
import { closeOpenings } from './closed';
import { gl } from './gl';
import { robotHost } from './host';
import { demoHost, load, type RobotPanels } from './load';
import { reactNative, shapes } from './shared';

const SHARED = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  'react-native': reactNative,
  'react-native-svg': shapes,
  '@shopify/react-native-skia': skia,
  'react-native-gesture-handler': gestures,
  'tassello/gl': gl,
};

type State =
  | { kind: 'loading' }
  | { kind: 'shown'; panels: RobotPanels }
  | { kind: 'none' }
  | { kind: 'failed'; problem: string };

export function Panels({ name, address }: { name: string; address: string }) {
  const scheme = useColorScheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The robot's code says when it is on the screen
  const [drawn, setDrawn] = useState(false);
  const host = useMemo(() => {
    const demo = Robot.demo();
    const phone = robotHost({ name, address });
    const robot = demo === null ? phone : demoHost(demo, phone);
    return {
      ...robot,
      drawn() {
        setDrawn(true);
        robot.drawn();
      },
    };
  }, [name, address]);

  useEffect(() => {
    let current = true;
    Robot.modules()
      .then((modules) => {
        closeOpenings();
        const files = modules.map(({ code, hash, ...module }) => ({ ...module, code: () => code ?? Robot.part(hash) }));
        return load(files, SHARED, host);
      })
      .then(
        (panels) => current && setState(panels ? { kind: 'shown', panels } : { kind: 'none' }),
        (e) => current && setState({ kind: 'failed', problem: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      current = false;
    };
  }, [host, attempt]);

  return (
    <gestures.GestureHandlerRootView style={styles.whole}>
      <StatusBar barStyle={scheme === 'light' ? 'dark-content' : 'light-content'} />
      {state.kind === 'shown' && <state.panels.Panels plugins={state.panels.plugins} />}
      {!(state.kind === 'shown' && drawn) && (
        <Waiting
          name={name}
          state={state}
          onRetry={() => {
            setState({ kind: 'loading' });
            setAttempt(attempt + 1);
          }}
          onOpen={() => host.openUrl(address.startsWith('https://') ? address : `http://${address}`)}
          onClose={host.close}
        />
      )}
    </gestures.GestureHandlerRootView>
  );
}

function Waiting(props: { name: string; state: State; onRetry: () => void; onOpen: () => void; onClose: () => void }) {
  const theme = useTheme();
  const { name, state } = props;
  const button = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: theme.surface2, opacity: pressed ? 0.6 : 1 }]}
      onPress={onPress}
    >
      <Text style={[styles.buttonText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.waiting, { backgroundColor: theme.bg }]}>
      {state.kind === 'none' ? (
        <>
          <Text style={[styles.text, { color: theme.text }]}>
            {name} has no panels for phones: its Tassello is of before. Update it, or open its page in the browser.
          </Text>
          {button('Open in the browser', props.onOpen)}
          {button('Back', props.onClose)}
        </>
      ) : state.kind === 'failed' ? (
        <>
          <Text style={[styles.text, { color: theme.text }]}>The panels of {name} could not be opened</Text>
          <Text style={[styles.text, { color: theme.muted }]}>{state.problem}</Text>
          {button('Try again', props.onRetry)}
          {button('Back', props.onClose)}
        </>
      ) : (
        <>
          <ActivityIndicator color={theme.muted} />
          <Text style={[styles.text, { color: theme.muted }]}>{name}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
  waiting: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  text: { fontSize: 15, textAlign: 'center' },
  button: {
    minHeight: 48,
    minWidth: 200,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
});
