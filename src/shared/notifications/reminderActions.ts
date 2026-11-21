import type { QueryClient } from '@tanstack/react-query';

import { isApiError } from '@/core/http/problem';
import { nowIn } from '@/core/dates/localDate';
import { snoozeUntil } from '@/core/dates/reminders';
import type { LocalDate } from '@/core/types';
import { tasksApi } from '@/data/tasks/api';
import { taskKeys } from '@/data/tasks/keys';
import type { Task } from '@/data/tasks/types';
import { tenancyKeys } from '@/data/tenancy/keys';
import type { Me } from '@/data/tenancy/types';
import i18n from '@/shared/i18n/i18n';
import { useToast } from '@/shared/ui';

import { syncReminders, type ReminderAction } from './reminders';

/**
 * The reminder as it is now (M177): its task while `occurrence` (the time a notification rang for) is still open, else
 * whether it was done or deleted, here or on another device.
 */
export async function freshReminder(taskId: string, occurrence: LocalDate | undefined, queryClient: QueryClient): Promise<Task | 'done' | 'deleted'> {
  try {
    const task = await queryClient.fetchQuery({ queryKey: taskKeys.detail(taskId), queryFn: () => tasksApi.get(taskId), staleTime: 0 });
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

/**
 * A banner's or the rang sheet's action (M114, M175): Done completes the task or reminder (a repeating one moves to its
 * next time, D110), the others snooze it; only while its occurrence is still open (M177), so an old banner never completes
 * the next time. Then the lists refetch and the phone's notifications follow. False when it was already done or deleted.
 */
export async function runReminderAction(action: ReminderAction, taskId: string, queryClient: QueryClient, occurrence?: LocalDate): Promise<boolean> {
  const me = queryClient.getQueryData<Me>(tenancyKeys.me);
  if (!me) return false;
  const task = await freshReminder(taskId, occurrence, queryClient);
  if (typeof task === 'string') {
    showGone(task);
    void syncReminders(me.timeZone);
    return false;
  }
  if (action === 'done') await tasksApi.complete(task);
  else await tasksApi.snooze(taskId, snoozeUntil(action, nowIn(me.timeZone)));
  await queryClient.invalidateQueries({ queryKey: taskKeys.views });
  await syncReminders(me.timeZone);
  return true;
}
