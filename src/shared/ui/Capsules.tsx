import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';

export interface CapsuleOption<T extends string> {
  value: T;
  label: string;
  /** Left of the label, e.g. an alarm. */
  icon?(color: string): ReactNode;
  accessibilityLabel?: string;
}

export interface CapsulesProps<T extends string> {
  options: CapsuleOption<T>[];
  value: T | null;
  onPick(value: T): void;
  /**
   * wrap: lines that wrap, for a label that grows · grow: one line that stretches to fill the width and scrolls only
   * when the words don't fit (M163) · scroll: one line that scrolls sideways.
   */
  layout?: 'wrap' | 'grow' | 'scroll';
  accessibilityLabel?: string;
}

/** One choice among a few as rounded capsules, the picked one solid (M114, M163). */
export function Capsules<T extends string>({ options, value, onPick, layout = 'wrap', accessibilityLabel }: CapsulesProps<T>) {
  const { colors, radius, space } = useTheme();
  const items = options.map((o) => {
    const on = o.value === value;
    const color = on ? colors.onAccent : colors.ink;
    return (
      <Pressable
        key={o.value}
        onPress={() => onPick(o.value)}
        accessibilityRole="radio"
        accessibilityLabel={o.accessibilityLabel ?? o.label}
        accessibilityState={{ checked: on }}
        style={[styles.capsule, layout === 'grow' && styles.grow, { borderRadius: radius.pill, paddingHorizontal: space.md, gap: space.xs, backgroundColor: on ? colors.accent : colors.surface2 }]}
      >
        {o.icon?.(color)}
        <Text variant="subhead" numberOfLines={1} style={[layout === 'grow' ? styles.whole : styles.label, { color }]}>{o.label}</Text>
      </Pressable>
    );
  });
  if (layout !== 'wrap')
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} contentContainerStyle={[{ gap: space.xs }, layout === 'grow' && styles.growLine]}>
        {items}
      </ScrollView>
    );
  return <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={[styles.row, styles.wrap, { gap: space.xs }]}>{items}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  wrap: { flexWrap: 'wrap' },
  capsule: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 7, maxWidth: '100%' },
  grow: { flexGrow: 1, flexShrink: 0, maxWidth: undefined },
  growLine: { flexGrow: 1 },
  label: { fontWeight: '600', flexShrink: 1 },
  whole: { fontWeight: '600', flexShrink: 0 },
});
