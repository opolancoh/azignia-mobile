import { create } from 'zustand';

import type { Id } from '@/core/types';

/** How long a ticked row stays, ticked and struck through, before it leaves (M170). */
const LINGER_MS = 1100;

const useLingering = create<{ ids: Record<Id, true> }>(() => ({ ids: {} }));
const timers = new Map<Id, ReturnType<typeof setTimeout>>();

const drop = (id: Id) => useLingering.setState((s) => {
  const ids = { ...s.ids };
  delete ids[id];
  return { ids };
});

/** Whether this task was just ticked and is still showing in place. */
export const useIsLingering = (id: Id) => useLingering((s) => !!s.ids[id]);

/**
 * Completing from a row (M170): the row shows it done for a second, then `then` runs (the toggle and its toast). A second
 * tap in that time takes it back. Kept outside the row, so leaving the screen doesn't cancel it.
 */
export function lingerThen(id: Id, then: () => void) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
    drop(id);
    return;
  }
  useLingering.setState((s) => ({ ids: { ...s.ids, [id]: true } }));
  timers.set(id, setTimeout(() => {
    timers.delete(id);
    drop(id);
    then();
  }, LINGER_MS));
}
