import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { Id, LocalDate } from '@/core/types';
import { collaborationApi } from '@/data/collaboration/api';
import { collaborationKeys } from '@/data/collaboration/keys';
import { useUnreadCount } from '@/data/collaboration/queries';
import type { NotificationKind } from '@/data/collaboration/types';
import { tasksApi } from '@/data/tasks/api';
import { taskKeys } from '@/data/tasks/keys';
import { meQuery } from '@/data/tenancy/queries';
import { activityState, openActivityGo } from '@/shared/components/useActivityState';
import { askForNotifications, readNotificationPermission, useNotificationPermission } from '@/shared/notifications/permission';
import { pushSupported, registerPush } from '@/shared/notifications/push';
import { perfCount } from '@/shared/perf/counters';
import { freshReminder, showGone, showSnoozed } from '@/shared/notifications/reminderActions';
import { isPush, isReminderAction } from '@/shared/notifications/reminders';
import { useReminderSheet } from '@/shared/quickAdd/reminderSheetStore';
import { useSessionStore } from '@/shared/session/sessionStore';

import { navigationRef } from './LinkWatcher';
import { showPushToast } from './pushToast';

/**
 * A mutation that makes notifications worth allowing (D97): `meta.asksNotifications(variables, me)` true after it
 * succeeds shows our sheet (joining or creating a team or shared list, giving a task to someone).
 */
type AsksNotifications = (variables: unknown, me: Id | null) => boolean;

type Navigate = (screen: string, params?: object) => void;

/** Runs `open` once the navigator is ready (a tap can arrive before it is, at launch). */
function whenReady(open: (navigate: Navigate) => void) {
  const go = () => {
    if (!navigationRef.isReady()) return false;
    open(navigationRef.navigate as Navigate);
    return true;
  };
  if (go()) return;
  const timer = setInterval(() => go() && clearInterval(timer), 200);
}

/** Kinds whose tap always opens their task (M88), with no request first: a pending assignment locks Task detail anyway. */
const OPENS_TASK = new Set<NotificationKind>(['commented', 'mentioned', 'taskHeld', 'assigned', 'assignmentAccepted']);

/**
 * A tapped push opens what its Activity row opens (M58) and marks it read: a task kind at once (M88), the others from the
 * same queries (fresh); when there's nowhere to go, Activity. A task gone by then opens Activity with a toast (Task detail,
 * `fromPush`). A tapped reminder opens its task, or the Reminder sheet for a reminder (D110); its actions are reminderBanner's (M180).
 */
async function openTapped(data: Record<string, unknown>, queryClient: QueryClient, action?: string) {
  if (isReminderAction(action)) return;
  if (!isPush(data)) {
    if (typeof data.taskId !== 'string') return;
    const taskId = data.taskId;
    const occurrence = typeof data.date === 'string' ? (data.date as LocalDate) : undefined;
    if (data.kind !== 'reminder') return whenReady((navigate) => navigate('TaskDetail', { taskId }));
    // Asked fresh before the sheet opens (M177, M181): one done or snoozed elsewhere says so instead of opening.
    const [now, me] = await Promise.all([freshReminder(taskId, occurrence, queryClient).catch(() => null), queryClient.ensureQueryData(meQuery).catch(() => null)]);
    if (typeof now === 'string') showGone(now);
    else if (!now || !me || !showSnoozed(now, me.timeZone)) useReminderSheet.getState().show(taskId);
    return;
  }
  const id = (key: string) => (typeof data[key] === 'string' ? (data[key] as Id) : null);
  void collaborationApi.markRead([id('notificationId')!]).then(() => queryClient.invalidateQueries({ queryKey: collaborationKeys.all })).catch(() => undefined);
  const taskId = id('taskId');
  if (taskId && OPENS_TASK.has(data.kind as NotificationKind)) {
    whenReady((navigate) => openActivityGo(navigate, { to: 'task', id: taskId, ...(id('commentId') ? { commentId: id('commentId')! } : {}) }, true));
    return;
  }
  const fetch = <T,>(queryKey: readonly unknown[], queryFn: () => Promise<T>) => queryClient.fetchQuery({ queryKey, queryFn }).catch(() => undefined);
  const [invitations, taskLists, teams, home] = await Promise.all([
    fetch(taskKeys.invitations, tasksApi.invitations),
    fetch(taskKeys.taskLists, tasksApi.taskLists),
    fetch(taskKeys.teams, tasksApi.teams),
    fetch(taskKeys.home, tasksApi.home),
  ]);
  const state = activityState(
    { kind: data.kind as NotificationKind, taskId: id('taskId'), commentId: id('commentId'), taskListId: id('taskListId'), teamId: id('teamId') },
    { invitations, taskLists, teams, home },
  );
  whenReady((navigate) => (state ? openActivityGo(navigate, state.go, true) : navigate('Activity')));
}

/**
 * Shown pushes already read (here, in Activity, or on another device) leave the Notification Center (M178). With more
 * unread than one page, only what is known to be read goes.
 */
async function clearReadPushes() {
  const shown = (await Notifications.getPresentedNotificationsAsync()).filter((n) => isPush(n.request.content.data));
  if (shown.length === 0) return;
  const { items, nextCursor } = await collaborationApi.notifications(200, true);
  if (nextCursor) return;
  const unread = new Set(items.map((n) => n.id));
  await Promise.all(shown.filter((n) => !unread.has(n.request.content.data?.notificationId as string)).map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
}

/**
 * Push on this phone (D97), mounted while signed in: registers the token (at launch, on coming back, once allowed, when
 * it changes); with the app open a push refreshes the bell and the screens (its task's detail and comments too, M88) and may show a toast (M173); keeps the icon's badge at the unread
 * count and removes shown pushes once read; opens what a tapped push or reminder is about; and shows our sheet after a change that makes notifications worth it.
 */
export function PushWatcher() {
  const queryClient = useQueryClient();
  const permission = useNotificationPermission((s) => s.status);
  const { data, dataUpdatedAt } = useUnreadCount();
  const unread = data?.count;

  useEffect(() => {
    void readNotificationPermission();
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void readNotificationPermission();   // maybe changed in Settings
      void registerPush().catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: collaborationKeys.all });   // read elsewhere: not after 5 minutes, as the rest (M181)
    });
    // Throws in Expo Go on Android (no push there).
    const token = pushSupported ? Notifications.addPushTokenListener((changed) => void registerPush(false, changed).catch(() => undefined)) : null;
    return () => {
      app.remove();
      token?.remove();
    };
  }, [queryClient]);

  // Signed in, or just allowed: register (again, for this user).
  useEffect(() => {
    if (permission === 'granted') void registerPush(true).catch(() => undefined);
  }, [permission]);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data ?? {};
      if (!isPush(data)) return;
      perfCount('pushes');
      void queryClient.invalidateQueries({ queryKey: collaborationKeys.all });
      void queryClient.invalidateQueries({ queryKey: taskKeys.views });
      if (typeof data.taskId === 'string') {
        // An open thread shows the new comment; the detail its new state.
        void queryClient.invalidateQueries({ queryKey: taskKeys.detail(data.taskId) });
        void queryClient.invalidateQueries({ queryKey: taskKeys.comments(data.taskId) });
      }
      showPushToast(n.request.content.title, n.request.content.body, data, () => void openTapped(data, queryClient));
    });
    // Opened by tapping one while closed (or signed out: it waits for sign-in), then any tap while running.
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      void openTapped(response.notification.request.content.data ?? {}, queryClient, response.actionIdentifier);
      void Notifications.clearLastNotificationResponseAsync();
    });
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => void openTapped(response.notification.request.content.data ?? {}, queryClient, response.actionIdentifier));
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [queryClient]);

  // On every fresh count, not only a new one: a push may have set the icon while the app was away.
  useEffect(() => {
    if (unread !== undefined && pushSupported && permission === 'granted') void Notifications.setBadgeCountAsync(unread).catch(() => undefined);
  }, [unread, dataUpdatedAt, permission]);

  // Reads here change the count; it's asked again as the app comes back, for reads elsewhere.
  useEffect(() => {
    if (unread !== undefined) void clearReadPushes().catch(() => undefined);
  }, [unread, dataUpdatedAt]);

  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'success') return;
        const asks = event.mutation.options.meta?.asksNotifications as AsksNotifications | undefined;
        if (asks?.(event.mutation.state.variables, useSessionStore.getState().userId)) void askForNotifications();
      }),
    [queryClient],
  );

  return null;
}
