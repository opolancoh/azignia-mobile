import type { QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { isApiError } from '@/core/http/problem';
import { formatLocalDate, formatLocalTime, nowIn } from '@/core/dates/localDate';
import { snoozeUntil } from '@/core/dates/reminders';
import type { LocalDate } from '@/core/types';
import { tasksApi } from '@/data/tasks/api';
import { taskKeys } from '@/data/tasks/keys';
import type { Task } from '@/data/tasks/types';
import { meQuery } from '@/data/tenancy/queries';
import i18n, { languages } from '@/shared/i18n/i18n';
import { useToast } from '@/shared/ui';

import { actsInBackground } from './backgroundActions';
import { syncReminders, type ReminderAction } from './reminders';

/**
 * The reminder as it is now (M177): its task while `occurrence` (the time a notification rang for) is still open, else
 * whether it was done or deleted, here or on another device.
 */
export async function freshReminder(taskId: string, occurrence: LocalDate | undefined, queryClient: QueryClient): Promise<Task | 'done' | 'deleted'> {
  try {
    const task = await queryClient.fetchQuery({ queryKey: taskKeys.detail(taskId), queryFn: () => tasksApi.get(taskId), staleTime: 0, retry: false });   // React Query's retries wait for the app to be open
    const current = task.status !== 'completed' && !!task.reminder && (!occurrence || task.reminder.date === occurrence);
    return current ? task : 'done';
  } catch (e) {
    if (isApiError(e) && e.status === 404) return 'deleted';
    throw e;
  }
}

export function showGone(gone: 'done' | 'deleted') {
  useToast.getState().show(gone === 'done' ? { message: i18n.t('reminders.alreadyDone'), check: true } : { message: i18n.t('reminders.gone') });
}

/** "Snoozed until 3:00 PM" when it was snoozed since it rang, here or on another device (M181); false when it wasn't. */
export function showSnoozed(task: Task, timeZone: string): boolean {
  const until = task.reminder?.snoozedUntil?.slice(0, 16);
  const now = nowIn(timeZone);
  if (!until || until <= `${now.date}T${now.time}`) return false;
  const time = formatLocalTime(until.slice(11), i18n.language);
  const when = until.slice(0, 10) === now.date ? time : `${formatLocalDate(until.slice(0, 10), i18n.language, { weekday: 'short' })}, ${time}`;
  useToast.getState().show({ message: i18n.t('reminders.snoozed', { time: when }) });
  return true;
}

/**
 * A banner's or the rang sheet's action (M114, M175): Done completes the task or reminder (a repeating one moves to its
 * next time, D110), the others snooze it; only while its occurrence is still open (M177), so an old banner never completes
 * the next time. Then the lists refetch and the phone's notifications follow. False when it was already done or deleted.
 */
export async function runReminderAction(action: ReminderAction, taskId: string, queryClient: QueryClient, occurrence?: LocalDate): Promise<boolean> {
  const me = await queryClient.ensureQueryData({ ...meQuery, retry: false });   // not loaded yet when the action started the app
  if (i18n.language !== me.language && (languages as readonly string[]).includes(me.language)) await i18n.changeLanguage(me.language);   // the sync below writes the notifications' texts
  const task = await freshReminder(taskId, occurrence, queryClient);
  if (typeof task === 'string') {
    if (!actsInBackground || AppState.currentState === 'active') showGone(task);
    await syncReminders(me.timeZone);
    return false;
  }
  if (action === 'done') await tasksApi.complete(task);
  else await tasksApi.snooze(taskId, snoozeUntil(action, nowIn(me.timeZone)));
  await queryClient.invalidateQueries({ queryKey: taskKeys.detail(taskId), exact: true });   // read just before the change: a stale version would fail the next save
  await queryClient.invalidateQueries({ queryKey: taskKeys.views });
  await syncReminders(me.timeZone);
  return true;
}
