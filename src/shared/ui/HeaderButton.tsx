import { Feather } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from './theme';

export interface HeaderButtonProps {
  icon: ComponentProps<typeof Feather>['name'];
  label: string;
  onPress(): void;
}

/** An icon in a screen's header, accent, with a 44-point target: a list's + before its ••• (M162). */
export function HeaderButton({ icon, label, onPress }: HeaderButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={styles.button}>
      <Feather name={icon} size={22} color={colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
