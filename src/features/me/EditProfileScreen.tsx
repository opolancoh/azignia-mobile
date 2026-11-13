import { useNavigation } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { limits } from '@/core/validation/limits';
import { avatarColors, avatarKey } from '@/core/validation/rules';
import { useUpdateMe } from '@/data/tenancy/mutations';
import { useMe } from '@/data/tenancy/queries';
import { Avatar } from '@/shared/components';
import { useHeaderSave } from '@/shared/hooks/useHeaderSave';
import { errorMessage } from '@/shared/i18n/errors';
import { Notice, Screen, SectionLabel, Text, TextField, useMissing, useTheme, useToast } from '@/shared/ui';

/**
 * Settings › Name and color (M41, M171): how others see you, the name and the circle color (D131), with your face
 * following as you type and pick. One Save in the header sends what changed.
 */
export function EditProfileScreen() {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const navigation = useNavigation();
  const me = useMe().data;
  const update = useUpdateMe();
  const [name, setName] = useState(me?.displayName ?? '');
  const [color, setColor] = useState(avatarKey(me?.avatarColor));
  const trimmed = name.trim();
  const nameChanged = trimmed !== me?.displayName;
  const colorChanged = color !== avatarKey(me?.avatarColor);
  const missing = useMissing();
  const nameInput = useRef<TextInputInstance>(null);
  const save = () => {
    if (!trimmed) {
      missing.flag();
      nameInput.current?.focus();
      return;
    }
    update.mutate(
      { ...(nameChanged && { displayName: trimmed }), ...(colorChanged && { avatarColor: color }) },
      { onSuccess: () => { navigation.goBack(); useToast.getState().show({ message: t('settings.saved') }); } },
    );
  };
  useHeaderSave(save, nameChanged || colorChanged, update.isPending);

  return (
    <Screen scroll edges={['bottom']}>
      <View style={{ gap: space.lg }}>
        <Text variant="title" accessibilityRole="header">{t('settings.editProfile')}</Text>
        {update.error && <Notice>{errorMessage(update.error)}</Notice>}
        <View style={[styles.head, { gap: space.md }]}>
          <Avatar name={trimmed || '?'} color={color} size={56} />
          <View style={styles.fill}>
            <Text variant="headline" numberOfLines={1}>{trimmed || me?.displayName}</Text>
            <Text variant="subhead" color="ink2" numberOfLines={1}>{me?.email}</Text>
          </View>
        </View>
        <Animated.View style={missing.shakeStyle}>
          <TextField
            ref={nameInput}
            label={t('settings.name')}
            value={name}
            onChangeText={setName}
            maxLength={limits.displayNameMax}
            autoComplete="name"
            returnKeyType="done"
            hint={t('settings.nameHint')}
            error={missing.missed && !trimmed ? t('auth.validation.nameRequired') : undefined}
          />
        </Animated.View>
      </View>
      <SectionLabel>{t('settings.circleColor')}</SectionLabel>
      <View style={[styles.swatches, { gap: space.xs }]} accessibilityRole="radiogroup">
        {avatarColors.map((c) => {
          const on = c === color;
          return (
            <Pressable key={c} onPress={() => setColor(c)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t(`avatarColors.${c}`)} style={styles.swatch}>
              <View style={[styles.ring, { borderColor: on ? colors.avatars[c] : 'transparent' }]}>
                <View style={[styles.dot, { backgroundColor: colors.avatars[c] }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  swatch: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 38, height: 38, borderRadius: 19 },
});
