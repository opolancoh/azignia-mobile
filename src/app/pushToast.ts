import * as Haptics from 'expo-haptics';

import type { NotificationKind } from '@/data/collaboration/types';
import i18n from '@/shared/i18n/i18n';
import { useToast } from '@/shared/ui/Toast';

import { navigationRef } from './LinkWatcher';

/** Kinds that ask something of the user; the others (comments, on hold, accepted) only update the bell. */
const NEEDS_ATTENTION = new Set<NotificationKind>(['assigned', 'mentioned', 'invited', 'assignmentRejected', 'assignmentDropped', 'assignmentCompleted']);

/** Pushes this close together share one toast. */
const GROUP_MS = 5000;

let lastAt = 0;
let count = 0;

/** True when the user is already looking at what the push is about. */
function alreadyOnIt(taskId: unknown) {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;
  if (!route) return false;
  if (route.name === 'Activity') return true;
  return route.name === 'TaskDetail' && (route.params as { taskId?: string } | undefined)?.taskId === taskId;
}

/**
 * A push that arrives while the app is open shows as a toast with View (no sound, a light haptic), for kinds that need
 * attention and only when the user isn't already on it. Several close together become "N new in Activity".
 */
export function showPushToast(title: string | null, body: string | null, data: Record<string, unknown>, open: () => void) {
  if (!NEEDS_ATTENTION.has(data.kind as NotificationKind) || alreadyOnIt(data.taskId)) return;
  const now = Date.now();
  const grouped = now - lastAt < GROUP_MS && useToast.getState().current !== null;
  count = grouped ? count + 1 : 1;
  lastAt = now;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  useToast.getState().show(
    count > 1
      ? { message: i18n.t('push.newInActivity', { count }), action: { label: i18n.t('push.view'), onPress: () => navigationRef.isReady() && navigationRef.navigate('Activity' as never) } }
      : { message: [title, body].filter(Boolean).join(': '), action: { label: i18n.t('push.view'), onPress: open } },
  );
}
