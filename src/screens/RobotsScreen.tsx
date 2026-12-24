// The phone's robots and how they are, and those announced nearby.

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { describe, type RobotCard } from '../robots/robot';
import type { NearbyRobot } from '../robots/robot_list';
import { Button, Notice } from './parts';
import { useTheme } from './theme';

function clock(time: number): string {
  const date = new Date(time);
  const sameDay = date.toDateString() === new Date().toDateString();
  const hours = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
  return sameDay ? hours : `${date.getDate()}/${date.getMonth() + 1}, ${hours}`;
}

export function RobotsScreen({
  cards,
  nearby,
  onAllow,
  onOpen,
  onRemove,
  onAdd,
  onAddNearby,
  onDemo,
}: {
  cards: readonly RobotCard[];
  // Those the phone does not have
  nearby: readonly NearbyRobot[];
  // Asks to reach the phone's networks; null: allowed already
  onAllow: (() => void) | null;
  onOpen: (card: RobotCard) => void;
  onRemove: (card: RobotCard) => void;
  onAdd: () => void;
  onAddNearby: (robot: NearbyRobot) => void;
  // Offered while there is no robot; null: there is none
  onDemo: (() => void) | null;
}) {
  const theme = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Robots
        </Text>
        <Button label="Add" onPress={onAdd} />
      </View>
      {onAllow && (
        <>
          <Notice tone="attention">
            To find your robots and connect to them, Tassello needs Android’s permission to reach devices on your networks.
          </Notice>
          <Button label="Allow" onPress={onAllow} />
        </>
      )}
      {cards.length === 0 && !onAllow && (
        <Text style={[styles.empty, { color: theme.muted }]}>
          {nearby.length > 0
            ? 'Add one of the robots found nearby.'
            : 'No robots yet. Those on this network running Tassello appear here. Add others by their address, or by the code on their page.'}
        </Text>
      )}
      {cards.length === 0 && onDemo && <Button label="Try a demo robot" quiet onPress={onDemo} />}
      {cards.map((card) => {
        const { text, tone } = describe(card, clock);
        const battery = card.state === 'online' ? card.summary?.battery : null;
        return (
          <Pressable
            key={card.robot.id}
            accessibilityRole="button"
            accessibilityLabel={`${card.robot.name}, ${text}${battery == null ? '' : `, battery ${battery}%`}`}
            accessibilityHint="Opens its panels. Hold to remove it"
            onPress={() => onOpen(card)}
            onLongPress={() => onRemove(card)}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: pressed ? theme.surface2 : theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: theme[tone] }]} />
            <View style={styles.who}>
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                {card.robot.name}
              </Text>
              <Text style={[styles.state, { color: theme[tone] }]} numberOfLines={2}>
                {text}
              </Text>
            </View>
            {battery != null && (
              <Text style={[styles.battery, { color: battery <= 15 ? theme.bad : theme.text }]}>{battery}%</Text>
            )}
          </Pressable>
        );
      })}
      {nearby.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.section, { color: theme.muted }]}>
            Nearby, not added yet
          </Text>
          {nearby.map((robot) => (
            <View key={robot.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.who}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {robot.name}
                </Text>
                <Text style={[styles.state, { color: theme.muted }]} numberOfLines={1}>
                  {robot.address}
                </Text>
              </View>
              <Button label="Add" quiet onPress={() => onAddNearby(robot)} />
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 28, fontWeight: '700' },
  empty: { fontSize: 16, lineHeight: 23, paddingVertical: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, padding: 14, borderWidth: 1, borderRadius: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  who: { flex: 1, gap: 3 },
  name: { fontSize: 17, fontWeight: '600' },
  state: { fontSize: 14 },
  battery: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  section: { fontSize: 14, marginTop: 12 },
});
