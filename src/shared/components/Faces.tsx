import { StyleSheet, View } from 'react-native';

import { avatarKey } from '@/core/validation/rules';
import { Text, useTheme } from '@/shared/ui';

/** Initials in a round avatar on the person's circle color (D131, M171); the default when they have none or it's unknown. */
export function Avatar({ name, color, size = 30 }: { name: string; color?: string | null; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.avatars[avatarKey(color)] }]}>
      <Text variant="caption" style={{ color: colors.onAvatar, fontSize: size < 28 ? 10 : 11 }}>{initials(name)}</Text>
    </View>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
});
