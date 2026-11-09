import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';

interface SectionAction {
  /** Left out, the label shows as an accent link instead ("Clear" over Remind me's days, M165). */
  icon?: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
}

interface SectionInfo {
  label: string;
  onPress: () => void;
}

/**
 * A small upper-case heading over a group of rows ("ALL TAGS", "CUSTOM"): label type, ink3, tracked out.
 * `action`: one icon or word at its right, in the accent (Share on a section of an error report or a logged call, M91).
 * `flush`: no space above, for the first thing on a page.
 * `info`: a grey ⓘ right after the words, that explains the section (the List page's kinds of lists, M111).
 */
export function SectionLabel({ children, style, action, info, flush = false }: { children: string; style?: StyleProp<TextStyle>; action?: SectionAction; info?: SectionInfo; flush?: boolean }) {
  const { colors, space } = useTheme();
  const label = (
    <Text variant="label" color="ink3" accessibilityRole="header" style={[{ letterSpacing: 0.6 }, !action && !info && { marginTop: flush ? 0 : space.xl, marginBottom: space.xs }, action && styles.grow, style]}>
      {children.toUpperCase()}
    </Text>
  );
  if (!action && !info) return label;
  return (
    <View style={[styles.row, { marginTop: flush ? 0 : space.xl, marginBottom: space.xs, gap: space.xs }]}>
      {label}
      {info && (
        <Pressable onPress={info.onPress} accessibilityRole="button" accessibilityLabel={info.label} hitSlop={14}>
          {({ pressed }) => <Feather name="info" size={14} color={colors.ink3} style={{ opacity: pressed ? 0.5 : 1 }} />}
        </Pressable>
      )}
      {action && (
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.label} hitSlop={12}>
          {({ pressed }) =>
            action.icon ? <Feather name={action.icon} size={16} color={colors.accent} style={{ opacity: pressed ? 0.5 : 1 }} />
            : <Text variant="subhead" color="accent" style={{ opacity: pressed ? 0.5 : 1 }}>{action.label}</Text>}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
