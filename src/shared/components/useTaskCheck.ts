import { useMutationState, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { LayoutAnimation } from 'react-native';

import type { Id } from '@/core/types';
import { taskKeys } from '@/data/tasks/keys';
import { useReopenTask } from '@/data/tasks/mutations';
import { cachedTask } from '@/data/tasks/optimistic';
import type { TaskSummary } from '@/data/tasks/types';
import { useDelayedFlag, useToast } from '@/shared/ui';

import { lingerThen, useIsLingering } from './completeLinger';

/** The next layout change (a row leaving or arriving) eases instead of jumping. Native, so off the JS thread. */
export const easeNextLayout = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));

/**
 * Whether a toggle on this task is on its way (M75), from the tap until the fresh lists are in, or the task itself, from
 * Add until the API has it and its assignee (M100). While it is, the whole row takes no taps (no Task detail with a
 * version about to change, no second toggle). Every task mutation's variables carry the task's `id`.
 */
export function useTaskSaving(taskId: Id | undefined) {
  return useMutationState({
    filters: { mutationKey: taskKeys.all, status: 'pending' },
    select: (m) => (m.state.variables as { id?: Id } | undefined)?.id,
  }).some((id) => !!taskId && id === taskId);
}

/** Whether this task is still being added (M100): its circle spins only after 300 ms (M56), so a fast answer shows none. */
function useTaskAdding(taskId: Id) {
  return useMutationState({
    filters: { mutationKey: taskKeys.creating, status: 'pending' },
    select: (m) => (m.state.variables as { id?: Id } | undefined)?.id,
  }).includes(taskId);
}

/**
 * A task's circle (M56, M75, option A): a tap eases the list and `run` sends the toggle, which moves the task at once in
 * every cache (`moveTask`): it lands in Completed (or back) right away. `saving` from then until the fresh lists are in,
 * wherever the task shows: its circle spins (`spinning`) and the row takes no taps (`saving`), so states never flip faster
 * than the server. Completing lingers first (M170): ticked and struck through for a second (`lingering`; a second tap
 * takes it back), then it moves, and a toast says Completed with Undo. Reopening moves at once.
 */
export function useTaskCheck(task: TaskSummary, run: (task: TaskSummary) => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const reopen = useReopenTask();
  const saving = useTaskSaving(task.id);
  const adding = useTaskAdding(task.id);
  const late = useDelayedFlag(adding);
  const lingering = useIsLingering(task.id);
  const tap = () => {
    if (saving) return;
    if (task.status === 'completed') {
      easeNextLayout();
      run(task);
      return;
    }
    if (!lingering) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    lingerThen(task.id, () => {
      easeNextLayout();
      run(task);
      useToast.getState().show({
        message: t('taskRow.completedToast'),
        check: true,
        action: { label: t('common.undo'), onPress: () => reopen.mutate({ ...(cachedTask(queryClient, task.id) ?? task), status: 'completed' }) },
      });
    });
  };
  /** The circle's spinner: at once for a toggle (M75), after 300 ms for a task being added. */
  const spinning = saving && (!adding || late);
  return { saving, spinning, tap, lingering };
}
