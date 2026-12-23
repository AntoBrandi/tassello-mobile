// TRIAL: a robot's widgets one under the other, in the engine of its own.

import * as skia from '@shopify/react-native-skia';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as native from 'react-native';
import * as gestures from 'react-native-gesture-handler';

import Robot, { type NativeSocketEvent } from '../native/NativeRobot';
import { closeOpenings } from './closed';
import { run } from './run';
import { reactNative } from './shared';

const { ScrollView, StyleSheet, Text, View } = native;

const widgets: { type: string; component: React.ComponentType }[] = [];
const topics = new Map<number, (message: unknown) => void>();
let next = 1;

const api = {
  defineNativeWidget: (widget: (typeof widgets)[number]) => widgets.push(widget),
  useTopic(topic: string, maxRate: number): unknown {
    const [message, setMessage] = React.useState<unknown>(null);
    React.useEffect(() => {
      const id = next++;
      topics.set(id, setMessage);
      const ask = () => Robot.send(JSON.stringify({ type: 'topic.subscribe', id, topic, maxRate }));
      asks.add(ask);
      ask();
      return () => {
        asks.delete(ask);
        topics.delete(id);
        Robot.send(JSON.stringify({ type: 'unsubscribe', id }));
      };
    }, [topic, maxRate]);
    return message;
  },
  publish: (topic: string, messageType: string, message: unknown) =>
    Robot.send(JSON.stringify({ type: 'ros.publish', topic, messageType, message })),
  request: (method: string, path: string, body: string | null) => Robot.request(method, path, body),
};
const asks = new Set<() => void>();

function hear({ kind, data, code }: NativeSocketEvent, say: (text: string) => void): void {
  if (kind === 'text') {
    const message = JSON.parse(data);
    if (message.type === 'message') {
      topics.get(message.id)?.(message.message);
    }
  } else {
    say(kind === 'open' ? 'Connected' : `Closed ${code} ${data}`);
    if (kind === 'open') {
      asks.forEach((ask) => ask());
    }
  }
}

export function Panels({ name }: { name: string }) {
  const [link, setLink] = React.useState('Connecting');
  const [state, setState] = React.useState<string | null>('Loading');
  React.useEffect(() => {
    const subscription = Robot.onSocket((event) => hear(event, setLink));
    Robot.connect();
    (async () => {
      const modules = await Robot.modules();
      closeOpenings();
      for (const module of modules) {
        run(module, {
          react: React,
          'react/jsx-runtime': jsxRuntime,
          'react-native': reactNative,
          'trial/whole': native,
          '@shopify/react-native-skia': skia,
          'react-native-gesture-handler': gestures,
          'tassello/native': api,
        });
      }
      setState(null);
      requestAnimationFrame(() => requestAnimationFrame(() => Robot.drawn()));
    })().catch((e) => setState(String(e)));
    return () => subscription.remove();
  }, []);
  return (
    <gestures.GestureHandlerRootView style={styles.whole}>
      <Text style={styles.title}>{name}</Text>
      <Text>{link}</Text>
      {state !== null ? (
        <Text>{state}</Text>
      ) : (
        <ScrollView>
          {widgets.map(({ type, component: Widget }) => (
            <View key={type}>
              <Widget />
            </View>
          ))}
        </ScrollView>
      )}
    </gestures.GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1, padding: 16, paddingTop: 48, backgroundColor: '#fff' },
  title: { fontSize: 20, fontWeight: '600' },
});
