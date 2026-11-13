import { useState } from 'react';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { warnHaptic } from './warnHaptic';

/**
 * A form's missing fields (M176): nothing shows until the first press of Add; then `missed` is true, each missing field
 * shows its line, and `flag` taps a warning haptic and shakes the first one (`shakeStyle` on its view).
 */
export function useMissing() {
  const [missed, setMissed] = useState(false);
  const x = useSharedValue(0);
  const reduced = useReducedMotion();
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const flag = () => {
    setMissed(true);
    void warnHaptic();
    if (!reduced) x.set(withSequence(...[-6, 6, -4, 4, 0].map((v) => withTiming(v, { duration: 55 }))));
  };
  return { missed, flag, shakeStyle };
}

export type ShakeStyle = ReturnType<typeof useMissing>['shakeStyle'];
