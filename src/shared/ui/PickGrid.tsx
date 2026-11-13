import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';

export interface PickCell {
  key: string;
  label: string;
  /** A second line under the label, for a tile (Remind me's “4:50 PM”, M166). */
  detail?: string;
  on?: boolean;
  disabled?: boolean;
  /** Today in a calendar: accent and bold. */
  marked?: boolean;
  accessibilityLabel?: string;
}

export interface PickGridProps {
  cells: (PickCell | null)[];
  /** Cells per line: 7 for days, 4 for months. null leaves a blank. */
  across: number;
  onPick(key: string): void;
  /**
   * cell: on a grey fill (1–31, months) · plain: a calendar's days, only the picked one in a circle · round: toggles in
   * grey circles (days of the week).
   */
  look?: 'cell' | 'plain' | 'round';
  /** Toggles (several on) instead of one choice. */
  multiple?: boolean;
  accessibilityLabel?: string;
  /** Nothing picked when Add was pressed (M176): the cells outlined in red. */
  invalid?: boolean;
}

/** Cells in equal columns, the picked ones solid (M163, azignia-design's PickGrid, DateGrid and DayToggles). */
export function PickGrid({ cells, across, onPick, look = 'cell', multiple = false, accessibilityLabel, invalid = false }: PickGridProps) {
  const { colors, radius } = useTheme();
  const rows = Array.from({ length: Math.ceil(cells.length / across) }, (_, r) => cells.slice(r * across, r * across + across));
  const size = look === 'round' ? 38 : 36;
  return (
    <View accessibilityRole={multiple ? undefined : 'radiogroup'} accessibilityLabel={accessibilityLabel} style={{ gap: look === 'plain' ? 2 : 6 }}>
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, { gap: look === 'cell' ? 6 : 0 }]}>
          {Array.from({ length: across }, (_, i) => {
            const c = row[i];
            if (!c) return <View key={`b${i}`} style={styles.slot} />;
            const fill = c.on ? colors.accent : look === 'plain' ? 'transparent' : colors.surface2;
            const ink = c.on ? colors.onAccent : look === 'round' ? colors.ink2 : c.marked ? colors.accent : c.disabled && look === 'plain' ? colors.ink3 : colors.ink;
            return (
              <View key={c.key} style={styles.slot}>
                <Pressable
                  onPress={() => onPick(c.key)}
                  disabled={c.disabled}
                  accessibilityRole={multiple ? 'checkbox' : 'radio'}
                  accessibilityLabel={c.accessibilityLabel ?? c.label}
                  accessibilityState={{ checked: !!c.on, disabled: !!c.disabled }}
                  style={({ pressed }) => [
                    styles.button,
                    look === 'cell' ? { alignSelf: 'stretch', minHeight: c.detail ? 56 : size, paddingHorizontal: 8, paddingVertical: c.detail ? 8 : 0, borderRadius: c.detail ? radius.md : radius.sm } : { width: size, height: size, borderRadius: size / 2 },
                    invalid && { borderWidth: 1, borderColor: colors.danger },
                    { backgroundColor: fill, opacity: c.disabled ? (look === 'plain' ? 0.45 : 0.4) : pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text variant={look === 'plain' ? 'body' : 'subhead'} numberOfLines={1} style={{ color: ink, fontWeight: look !== 'plain' || c.on || c.marked ? '700' : '400' }}>{c.label}</Text>
                  {c.detail && <Text variant="footnote" numberOfLines={1} style={{ color: c.on ? colors.onAccent : colors.ink2 }}>{c.detail}</Text>}
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  slot: { flex: 1, alignItems: 'center' },
  button: { alignItems: 'center', justifyContent: 'center' },
});
