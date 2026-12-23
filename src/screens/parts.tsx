// What the screens share.

import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from './theme';

export function Button({
  label,
  onPress,
  quiet = false,
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  const colour = quiet ? theme.accent : theme.onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        quiet ? { borderColor: theme.border, borderWidth: 1 } : { backgroundColor: theme.accent },
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      {busy ? <ActivityIndicator color={colour} /> : <Text style={[styles.buttonText, { color: colour }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={theme.muted}
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
        {...input}
      />
    </View>
  );
}

export function Notice({ tone, children }: { tone: 'attention' | 'bad'; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { borderColor: theme[tone] }]}>
      <Text style={[styles.noticeText, { color: theme.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
  field: { gap: 6 },
  label: { fontSize: 14 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, fontSize: 16 },
  notice: { borderWidth: 1, borderRadius: 10, padding: 12 },
  noticeText: { fontSize: 15, lineHeight: 21 },
});
