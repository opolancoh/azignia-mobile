import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';

import { pool } from '@/core/async/pool';
import { todayIn } from '@/core/dates/localDate';
import { isApiError } from '@/core/http/problem';
import type { Id } from '@/core/types';
import { http } from '@/data/http';
import { tenancyKeys } from '@/data/tenancy/keys';
import type { Me } from '@/data/tenancy/types';

import { tasksApi, type Versioned } from './api';
import { taskKeys } from './keys';
import { insertTask, moveTask, removeTask, replaceTask, settleTask, type Move, type NewTaskPlace } from './optimistic';
import { assignTarget, isEmailAssignee } from './types';
import type { Comment, CommentsPage, TaskList, CreateTaskRequest, DeletedItem, MembersOf, OpenInvitation, Tag, Task, TaskSummary, Team, TeamRole, UpdateTaskListRequest, UpdateTaskRequest, UserRef } from './types';

/** A task to add (M100): `id` from `newTaskId()`, the same on Can't connect's Try again. */
export interface NewTask {
  id: Id;
  body: CreateTaskRequest;
  /** Assigned while adding (M43): POST /tasks takes none, so :assign follows. */
  assignee?: UserRef;
}

/** A new task's id: a UUIDv7 picked before the API has it, so its row keeps its key (M100). */
export const newTaskId = () => http().newId();
/** An Idempotency-Key the caller keeps across tries (an invitation sent again after an error, M116). */
export const newIdempotencyKey = () => http().newId();

/**
 * Creates a task at once (M100): its row goes into every cached list that takes it (`insertTask`) before the POST, its
 * circle spinning and the row taking no taps until the answer, which replaces it in place. Creates run one at a time
 * (`scope`), so each lands on top in the order added. An error takes the row out with a toast, or Can't connect's
 * capsule whose Try again sends the same id (also the Idempotency-Key: never a second task). The assignee follows as a
 * mutation of its own (`assignNew`): failing it keeps the task. Then the views, the task lists' counts (the Inbox may be
 * new, D59) and the tags refetch, once no other create is on its way (it would drop that one's row for a moment).
 */
export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: taskKeys.creating,
    scope: { id: 'create-task' },
    meta: { asksNotifications: givesNewTask, toastError: true },
    onMutate: async (task: NewTask) => {
      const draft = draftRow(queryClient, task);
      if (draft) await insertTask(queryClient, draft.row, draft.place);
    },
    mutationFn: ({ id, body }: NewTask) => tasksApi.createTask({ ...body, id }),
    onSuccess: (task, { assignee }) => {
      if (!assignee) return replaceTask(queryClient, task);
      settleTask(queryClient, task);   // the row keeps its assignee until :assign answers
      assignNew(queryClient, task, assignee);
    },
    onError: (_error, { id }) => removeTask(queryClient, id),
    onSettled: (_task, error, { assignee }) => {
      if ((assignee && !error) || queryClient.isMutating({ mutationKey: taskKeys.creating }) > 1) return;
      refetchAfterCreate(queryClient);
    },
  });
}

const refetchAfterCreate = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: taskKeys.views });
  queryClient.invalidateQueries({ queryKey: taskKeys.taskLists });
  queryClient.invalidateQueries({ queryKey: taskKeys.tags });
  queryClient.invalidateQueries({ queryKey: MEMBERS });
};

/**
 * The assignee of a task just created (M43, M100), as its own mutation: an error keeps the task and says why in a toast,
 * or Can't connect's Try again assigns again. Its row stays locked (`taskKeys.assigning`) until the answer.
 */
function assignNew(queryClient: QueryClient, task: Task, to: UserRef) {
  queryClient.getMutationCache().build(queryClient, {
    mutationKey: taskKeys.assigning,
    meta: { toastError: true },
    mutationFn: (created: Task) => tasksApi.assign(created, assignTarget(to.id)),
    onSuccess: (saved: Task) => replaceTask(queryClient, saved),
    onSettled: () => refetchAfterCreate(queryClient),
  }).execute(task).catch(() => undefined);
}

/** The row a new task shows before the API answers, and what placing it needs; none until the task lists are in. */
function draftRow(queryClient: QueryClient, { id, body, assignee }: NewTask): { row: TaskSummary; place: NewTaskPlace } | undefined {
  const lists = queryClient.getQueryData<TaskList[]>(taskKeys.taskLists);
  const list = lists?.find((c) => (body.taskListId ? c.id === body.taskListId : c.isInbox));
  if (!list) return undefined;
  const me = queryClient.getQueryData<Me>(tenancyKeys.me);
  const colors = queryClient.getQueryData<Tag[]>(taskKeys.tags);
  const due = body.dueDate ?? null;
  const at = (time: string) => (time.length === 5 ? `${time}:00` : time);
  const reminder = body.reminderDate && body.reminderTime ? { date: body.reminderDate, time: at(body.reminderTime) } : null;
  const byEmail = isEmailAssignee(assignee?.id);
  const row: TaskSummary = {
    id,
    kind: body.kind ?? 'task',
    taskList: { id: list.id, name: list.name, color: list.color, isInbox: list.isInbox, team: list.team },
    title: body.title,
    hasNotes: !!body.notes,
    isImportant: !!body.isImportant,
    dueDate: due,
    repeats: !!body.repeat,
    status: 'open',
    completedAt: null,
    assignee: assignee && !byEmail ? assignee : null,
    assignmentStatus: assignee ? (assignee.id === me?.id ? 'accepted' : 'pending') : null,
    invitedEmail: byEmail ? assignee!.displayName : null,
    awaitsConfirmation: false,
    stepsDone: 0,
    stepsTotal: 0,
    tags: (body.tags ?? []).map((name) => ({ name, color: colors?.find((g) => g.name.toLowerCase() === name.toLowerCase())?.color ?? null })),
    version: 0,
    reminder,
  };
  return { row, place: { today: me ? todayIn(me.timeZone) : undefined, mine: list.isInbox || list.sharing === 'private', sortMode: list.sortMode } };
}

/**
 * `meta.asksNotifications` (app/PushWatcher): after these succeed, the app asks to allow notifications if it never has
 * (D97): giving a task to someone else, creating a team, inviting, joining.
 */
const always = () => true;
const givesTask = (v: { assignee?: Id | null }, me: Id | null) => !!v.assignee && v.assignee !== me;
const givesNewTask = (v: NewTask, me: Id | null) => !!v.assignee && v.assignee.id !== me;

/** Every team's and list's people, whose workload counts (M79) change with any task. */
const MEMBERS = ['tasks', 'members'] as const;

/** After any change to a task: every list, the task lists' counts and people's workload (M79) are refetched. */
function useRefetchTasks() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: taskKeys.views });
    queryClient.invalidateQueries({ queryKey: taskKeys.taskLists });
    queryClient.invalidateQueries({ queryKey: MEMBERS });
  };
}

/**
 * A toggle that shows at once (M56, M75): `onMutate` moves the task in every cache (`moveTask`), an error puts them back
 * and shows a toast (`meta.toastError`, app/queryClient.ts). The answer's version goes into the caches, and the mutation
 * stays pending until the refetch is in: rows read that (`key`) and keep the task locked, so a second tap never sends a
 * stale version or races the first one.
 */
function useTaskToggle(key: readonly string[], send: (task: TaskSummary) => Promise<Task>, to: Move) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: key,
    mutationFn: send,
    onMutate: (task: TaskSummary) => moveTask(queryClient, task, to),
    onSuccess: (saved) => settleTask(queryClient, saved),
    onError: (_error, _task, restore) => restore?.(),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: MEMBERS });   // not awaited: the row waits only for its own lists
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.views }),
        queryClient.invalidateQueries({ queryKey: taskKeys.taskLists }),
      ]);
    },
    meta: { toastError: true },
  });
}

/** POST /tasks/{id}:complete. */
export const useCompleteTask = () => useTaskToggle(taskKeys.completing, tasksApi.complete, 'completed');

/** POST /tasks/{id}:confirm: the assignee completed it for the caller, who saw it (D71). It leaves the open tasks. */
export const useConfirmTask = () => useTaskToggle(taskKeys.confirming, tasksApi.confirm, 'completed');

/** PATCH /tasks/{id}, e.g. `{ dueDate: today }` to move a task to today. */
export function useUpdateTask() {
  const refetch = useRefetchTasks();
  return useMutation({ mutationFn: ({ task, body }: { task: TaskSummary; body: UpdateTaskRequest }) => tasksApi.update(task, body), onSettled: refetch });
}

/**
 * On hold (D91): put a task on hold (or change why, until when, who resumes it), or resume it, optionally with a new due
 * date. Not optimistic: the row moves between the open tasks and the On hold section when the lists refetch; Task detail
 * gets the answer at once.
 */
export function useHoldTask() {
  const queryClient = useQueryClient();
  const refetch = useRefetchTasks();
  return useMutation({
    mutationFn: ({ task, reason, until, resumerId }: { task: Pick<Task, 'id' | 'version'>; reason: string; until?: string | null; resumerId?: Id | null }) =>
      tasksApi.hold(task, { reason, until: until ?? null, resumerId: resumerId ?? null }),
    onSuccess: (task) => queryClient.setQueryData(taskKeys.detail(task.id), task),
    onSettled: refetch,
  });
}

export function useResumeTask() {
  const queryClient = useQueryClient();
  const refetch = useRefetchTasks();
  return useMutation({
    mutationFn: ({ task, dueDate }: { task: Pick<Task, 'id' | 'version'>; dueDate?: string }) => tasksApi.resume(task, dueDate),
    onSuccess: (task) => queryClient.setQueryData(taskKeys.detail(task.id), task),
    onSettled: refetch,
  });
}

/** Accept or decline (with an optional reason) a task assigned to the caller, while Pending. */
export function useAnswerAssignment() {
  const refetch = useRefetchTasks();
  return useMutation({ mutationFn: ({ task, accept, reason }: { task: TaskSummary; accept: boolean; reason?: string }) => tasksApi.answerAssignment(task, accept, reason), onSettled: refetch });
}

/**
 * Join or decline an invitation (D68). Joining adds task lists (and maybe a team), so every list and the task lists
 * refetch; declining only drops it from Today and the invitations. Also after an error, so one answered on another
 * device leaves this one (`invitationGone`).
 */
export function useAnswerInvitation() {
  const refetch = useRefetchTasks();
  return useMutation({
    mutationFn: ({ id, join }: { id: Id; join: boolean }) => tasksApi.answerInvitation(id, join),
    meta: { asksNotifications: (v: { join: boolean }) => v.join },
    onSettled: refetch,
  });
}

/** The invitation was answered elsewhere (another device), taken back or expired: there's nothing left to answer. */
export const invitationGone = (error: unknown) => isApiError(error) && (error.code === 'invitation.not_found' || error.code === 'invitation.expired');

/** A command on one task (complete, reopen, skip), for `useChangeTask`. */
export interface TaskChange {
  /**
   * Calls the API with the task as last read (its version is the If-Match). Undefined when the caller no longer sees it
   * (an assignee from outside the list declined it or gave it back, D70).
   */
  run(task: Task): Promise<Task | undefined>;
  /** Complete or reopen (M75): the circle shows the spinner and takes no taps until the answer. */
  toggle?: boolean;
  /** The task as it should look right away; rolled back if the command fails (06-mobile.md, Data). */
  optimistic?(task: Task): Task;
}

/**
 * Runs a command on one task (Task detail's circle and Skip), one at a time (`scope`), against the latest version.
 * A 412 rereads the task and runs it once more. Afterwards every list and the task lists' counts refetch.
 */
export function useChangeTask(taskId: Id) {
  const queryClient = useQueryClient();
  const refetchLists = useRefetchTasks();
  const key = taskKeys.detail(taskId);
  const read = () => queryClient.fetchQuery({ queryKey: key, queryFn: () => tasksApi.get(taskId), staleTime: 0 });

  return useMutation({
    scope: { id: `task-${taskId}` },
    onMutate: async (change: TaskChange) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Task>(key);
      if (before && change.optimistic) queryClient.setQueryData(key, change.optimistic(before));
      return { before };
    },
    mutationFn: async (change: TaskChange) => {
      const task = queryClient.getQueryData<Task>(key) ?? (await read());
      const keep = (next: Task | undefined) => (next ? queryClient.setQueryData(key, next) : queryClient.removeQueries({ queryKey: key }));
      try {
        keep(await change.run(task));
      } catch (e) {
        if (!isApiError(e) || e.status !== 412) throw e;
        keep(await change.run(await read()));
      }
    },
    onError: (_error, _change, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
      queryClient.invalidateQueries({ queryKey: key });
    },
    onSettled: refetchLists,
  });
}

/**
 * Task detail's Save (M26): every changed field in one PATCH (D56) against `version`, the one the edits started from.
 * The saved task replaces the cached one; lists, task list and tag counts refetch. A 412 reaches the caller, which
 * rereads the task and keeps the edits on top of it.
 */
export function useSaveTask(taskId: Id) {
  const queryClient = useQueryClient();
  const refetchLists = useRefetchTasks();
  const key = taskKeys.detail(taskId);
  return useMutation({
    scope: { id: `task-${taskId}` },
    meta: { asksNotifications: givesTask },
    // The PATCH, then the assignee when it changed (assigning isn't a PATCH field, M43), each on the version the last returned.
    mutationFn: async ({ version, body, assignee }: { version: number; body: UpdateTaskRequest; assignee?: Id | null }) => {
      let task = Object.keys(body).length ? await tasksApi.update({ id: taskId, version }, body) : undefined;
      const current = { id: taskId, version: task?.version ?? version };
      if (assignee !== undefined) task = assignee ? await tasksApi.assign(current, assignTarget(assignee)) : await tasksApi.unassign(current);
      return task ?? tasksApi.get(taskId);
    },
    onSuccess: (task) => queryClient.setQueryData(key, task),
    onSettled: () => {
      refetchLists();
      queryClient.invalidateQueries({ queryKey: taskKeys.tags });
    },
  });
}

/**
 * Snooze from a banner or a row (D110): the reminder rings again at `until` (local), keeping its own time. The phone's
 * notifications follow with the next sync (any mutation).
 */
export function useSnoozeReminder() {
  const refetch = useRefetchTasks();
  return useMutation({
    mutationFn: ({ taskId, until }: { taskId: Id; until: string }) => tasksApi.snooze(taskId, until),
    meta: { toastError: true },
    onSettled: refetch,
  });
}

/** A reminder's own edit (M114): title, notes, repeat and its time in one PATCH; Make it a task. */
export function useReminderActions() {
  const refetch = useRefetchTasks();
  const queryClient = useQueryClient();
  const settle = (task?: Task) => {
    if (task) queryClient.setQueryData(taskKeys.detail(task.id), task);
    refetch();
  };
  const save = useMutation({
    mutationFn: ({ task, body }: { task: Pick<Task, 'id' | 'version'>; body: UpdateTaskRequest }) => tasksApi.update(task, body),
    meta: { toastError: true },
    onSettled: settle,
  });
  const makeTask = useMutation({ mutationFn: (task: Pick<Task, 'id' | 'version'>) => tasksApi.makeTask(task), meta: { toastError: true }, onSettled: settle });
  return { save, makeTask };
}

/** DELETE /tasks/{id}: the task goes to Recently Deleted; `useRestoreTask` brings it back. */
export function useDeleteTask({ toastError = false } = {}) {
  const refetch = useRefetchTasks();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (task: Pick<Task, 'id' | 'version'>) => tasksApi.remove(task),
    meta: { toastError },
    onError: (_error, task) => void queryClient.invalidateQueries({ queryKey: taskKeys.detail(task.id), exact: true }),   // a stale version would fail again
    onSettled: refetch,
  });
}

/** POST /tasks/{id}:assign { userId }, or :unassign with `to` null, from a row (a declined task's Review, M102). */
export function useReassignTask() {
  const refetch = useRefetchTasks();
  return useMutation({ mutationFn: ({ task, to }: { task: TaskSummary; to: Id | null }) => (to ? tasksApi.assign(task, to) : tasksApi.unassign(task)), onSettled: refetch });
}

/**
 * Undo for a delete, called from a toast after the screen has closed (so a plain function, not a hook): the
 * deleted task's version comes from Recently Deleted (newest first, so it's on the first page), then POST :restore.
 */
export async function restoreTask(queryClient: QueryClient, taskId: Id): Promise<void> {
  const { items } = await tasksApi.recentlyDeleted(20);
  const item = items.find((x) => x.kind === 'task' && x.id === taskId);
  if (item) await tasksApi.restore(item);
  queryClient.invalidateQueries({ queryKey: taskKeys.views });
  queryClient.invalidateQueries({ queryKey: taskKeys.taskLists });
}

/**
 * Changes to task lists, teams, people and tags (Browse, M38). Each refetches what it touches: Browse's lists
 * (task lists, teams, tags), the task views when tasks move with them, Recently Deleted after a delete or restore.
 */
function useRefetchBrowse() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: taskKeys.taskLists });
    queryClient.invalidateQueries({ queryKey: taskKeys.teams });
    queryClient.invalidateQueries({ queryKey: taskKeys.tags });
    queryClient.invalidateQueries({ queryKey: taskKeys.views });
  };
}

/**
 * Delete completed tasks (M118, D112): a list's completed tasks to Recently Deleted in one request; `undo` restores each,
 * 4 at a time. Both refetch the lists after.
 */
export function useClearCompleted() {
  const refetch = useRefetchBrowse();
  const clear = useMutation({
    mutationFn: (taskListId: Id) => tasksApi.clearCompleted(taskListId),
    onSettled: refetch,
  });
  const undo = useMutation({
    mutationFn: (items: Versioned[]) => pool(items, async (item) => void (await tasksApi.restore(item))),
    onSettled: refetch,
  });
  return { clear, undo };
}

export const useCreateTaskList = () => useMutation({ mutationFn: tasksApi.createTaskList, onSettled: useRefetchBrowse() });

export const useUpdateTaskList = () =>
  useMutation({ mutationFn: ({ taskList, body }: { taskList: TaskList; body: UpdateTaskListRequest }) => tasksApi.updateTaskList(taskList, body), onSettled: useRefetchBrowse() });

export const useArchiveTaskList = () =>
  useMutation({ mutationFn: ({ taskList, archive }: { taskList: TaskList; archive: boolean }) => tasksApi.archiveTaskList(taskList, archive), onSettled: useRefetchBrowse() });

export const useDeleteTaskList = () => useMutation({ mutationFn: (taskList: TaskList) => tasksApi.deleteTaskList(taskList), onSettled: useRefetchBrowse() });

/** The caller's Browse order (task_list_position): every task list id in the new order. Optimistic: the list reorders at once. */
export function useReorderTaskLists() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: Id[]) => tasksApi.reorderTaskLists(ids),
    onMutate: (ids) => {
      const before = queryClient.getQueryData<TaskList[]>(taskKeys.taskLists);
      if (before) queryClient.setQueryData(taskKeys.taskLists, [...before].sort((a, b) => order(ids, a.id) - order(ids, b.id)));
      return { before };
    },
    onError: (_e, _ids, context) => context?.before && queryClient.setQueryData(taskKeys.taskLists, context.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.taskLists }),
  });
}

/** The caller's team order in Spaces (team_position, D108). Optimistic, like task lists. */
export function useReorderTeams() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: Id[]) => tasksApi.reorderTeams(ids),
    onMutate: (ids) => {
      const before = queryClient.getQueryData<Team[]>(taskKeys.teams);
      if (before) queryClient.setQueryData(taskKeys.teams, [...before].sort((a, b) => order(ids, a.id) - order(ids, b.id)));
      return { before };
    },
    onError: (_e, _ids, context) => context?.before && queryClient.setQueryData(taskKeys.teams, context.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.teams }),
  });
}

/** The caller's tag order. Optimistic, like task lists. */
export function useReorderTags() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (names: string[]) => tasksApi.reorderTags(names),
    onMutate: (names) => {
      const before = queryClient.getQueryData<Tag[]>(taskKeys.tags);
      if (before) queryClient.setQueryData(taskKeys.tags, [...before].sort((a, b) => order(names, a.name) - order(names, b.name)));
      return { before };
    },
    onError: (_e, _names, context) => context?.before && queryClient.setQueryData(taskKeys.tags, context.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.tags }),
  });
}

const order = <T,>(list: T[], x: T) => { const i = list.indexOf(x); return i < 0 ? list.length : i; };

export const useCreateTeam = () => useMutation({ mutationFn: (name: string) => tasksApi.createTeam(name), meta: { asksNotifications: always }, onSettled: useRefetchBrowse() });

export const useRenameTeam = () => useMutation({ mutationFn: ({ team, name }: { team: Team; name: string }) => tasksApi.renameTeam(team, name), onSettled: useRefetchBrowse() });

export const useDeleteTeam = () => useMutation({ mutationFn: (team: Team) => tasksApi.deleteTeam(team), onSettled: useRefetchBrowse() });

/** Remove someone from a team or task list; on yourself, leave it (its lists leave Browse). */
export function useRemoveMember() {
  const queryClient = useQueryClient();
  const refetch = useRefetchBrowse();
  return useMutation({
    mutationFn: ({ of, userId }: { of: MembersOf; userId: Id }) => tasksApi.removeMember(of, userId),
    onSettled: (_r, _e, { of }) => {
      queryClient.invalidateQueries({ queryKey: taskKeys.members(of.kind, of.id) });
      refetch();
    },
  });
}

/** Make someone an Owner or a Member (Owners, D125): the people and the caller's teams and lists refetch (their role may change). */
export function useChangeRole(of: MembersOf) {
  const queryClient = useQueryClient();
  const refetch = useRefetchBrowse();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: Id; role: TeamRole }) => tasksApi.changeRole(of, userId, role),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.members(of.kind, of.id) });
      refetch();
    },
  });
}

/** An invitation being sent (M116): to an email, or to someone picked from GET /people. `key` is its Idempotency-Key. */
export type NewInvitation = { key: string; role?: TeamRole } & ({ email: string; person?: never } | { person: UserRef; email?: never });

/** The open invitation a new one replaces (the API sends it again), if any. */
export const sameInvitation = (open: readonly OpenInvitation[] | undefined, v: NewInvitation) =>
  open?.find((x) => (v.person ? x.invitee?.id === v.person.id : x.email.toLowerCase() === v.email.toLowerCase()));

/**
 * Invites at once (M116, as M100): the row joins Invited before the POST, sending, or an open one for that email or person
 * turns sending; the API's answer replaces it. Invites go one at a time (`scope`); an error takes the row back out.
 * The open invitations refetch once none is on its way.
 */
export function useSendInvitation(of: MembersOf) {
  const queryClient = useQueryClient();
  const key = taskKeys.openInvitations(of.kind, of.id);
  const mutationKey = [...key, 'sending'];
  const set = (change: (open: OpenInvitation[]) => OpenInvitation[]) => queryClient.setQueryData<OpenInvitation[]>(key, (open) => change(open ?? []));
  return useMutation({
    mutationKey,
    scope: { id: `invite-${of.kind}-${of.id}` },
    meta: { asksNotifications: always },
    onMutate: async (v: NewInvitation) => {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      const previous = sameInvitation(queryClient.getQueryData<OpenInvitation[]>(key), v);
      if (previous) set((open) => open.map((x) => (x.id === previous.id ? { ...x, sending: true } : x)));
      else set((open) => [...open, { id: v.key, email: v.email ?? '', invitee: v.person ?? null, expiresAt: '', role: v.role ?? 'member', sending: true }]);
      return { id: previous?.id ?? v.key, previous };
    },
    mutationFn: (v: NewInvitation) => (v.person ? tasksApi.inviteUser(of, v.person.id, v.role ?? 'member', v.key) : tasksApi.invite(of, v.email, v.role ?? 'member', v.key)),
    onSuccess: (invitation, _v, context) => set((open) => open.map((x) => (x.id === context.id ? invitation : x))),
    onError: (_error, _v, context) =>
      context && set((open) => (context.previous ? open.map((x) => (x.id === context.id ? context.previous! : x)) : open.filter((x) => x.id !== context.id))),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
  });
}

/**
 * Invites by user id (D89): someone picked from GET /people, or the people with tasks given from a list being shared
 * (D88, M71: "Invite them too"). The open invitations refetch.
 */
export function useInvitePeople(of: MembersOf) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userIds: Id[]) => Promise.all(userIds.map((userId) => tasksApi.inviteUser(of, userId, 'member'))),
    meta: { asksNotifications: always },
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.openInvitations(of.kind, of.id) }),
  });
}

export function useRevokeInvitation(of: MembersOf) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => tasksApi.revokeInvitation(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.openInvitations(of.kind, of.id) }),
  });
}

/** A tag's color (the caller's own), name (rename or merge into an existing one) or deletion (D60). */
export const useSaveTag = () => useMutation({ mutationFn: ({ name, color }: { name: string; color: string | null }) => tasksApi.saveTag(name, color), onSettled: useRefetchBrowse() });

export const useRenameTag = () =>
  useMutation({ mutationFn: ({ name, to, merge }: { name: string; to: string; merge: boolean }) => (merge ? tasksApi.mergeTag(name, to) : tasksApi.renameTag(name, to)), onSettled: useRefetchBrowse() });

export const useDeleteTag = () => useMutation({ mutationFn: (name: string) => tasksApi.deleteTag(name), onSettled: useRefetchBrowse() });

/** Restore something from Recently Deleted with its version. */
export const useRestoreItem = () =>
  useMutation({
    mutationFn: (item: DeletedItem) =>
      item.kind === 'task' ? tasksApi.restore(item).then(() => undefined) : item.kind === 'taskList' ? tasksApi.restoreTaskList(item) : tasksApi.restoreTeam(item),
    onSettled: useRefetchBrowse(),
  });

/** POST /tasks/{id}:reopen from a list (Completed rows, search). */
export const useReopenTask = () => useTaskToggle(taskKeys.reopening, tasksApi.reopen, 'open');

/**
 * Comments (D92): not optimistic; a sent comment joins the thread when the API answers (the field keeps the text until
 * then), and the rows' counts refetch. Edit and delete change the thread in place.
 */
export function useCommentActions(taskId: Id) {
  const queryClient = useQueryClient();
  const key = taskKeys.comments(taskId);
  const edit = (change: (items: Comment[]) => Comment[]) =>
    queryClient.setQueryData<InfiniteData<CommentsPage>>(key, (data) => data && { ...data, pages: data.pages.map((p) => ({ ...p, items: change(p.items) })) });
  const counts = () => {
    queryClient.invalidateQueries({ queryKey: taskKeys.views });
    queryClient.invalidateQueries({ queryKey: taskKeys.detail(taskId), exact: true });
  };
  const add = useMutation({
    mutationFn: (body: string) => tasksApi.addComment(taskId, body),
    onSuccess: (comment) => {
      queryClient.setQueryData<InfiniteData<CommentsPage>>(key, (data) =>
        data ? { ...data, pages: data.pages.map((p, i) => (i === 0 ? { ...p, items: [comment, ...p.items] } : p)) } : data);
      counts();
    },
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: Id; body: string }) => tasksApi.editComment(id, body),
    onSuccess: (comment) => edit((items) => items.map((x) => (x.id === comment.id ? comment : x))),
  });
  const remove = useMutation({
    mutationFn: (id: Id) => tasksApi.removeComment(id).then(() => id),
    onSuccess: (id) => {
      edit((items) => items.filter((x) => x.id !== id));
      counts();
    },
  });
  return { add, update, remove };
}

/** A team's invite link (D95): New link (the old stops working) or Turn off; the team's link refetches. */
export function useNewInviteLink(teamId: Id) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => tasksApi.newInviteLink(teamId), onSuccess: (state) => queryClient.setQueryData(taskKeys.inviteLink(teamId), state) });
}

/** Join from a link (D95): afterwards Spaces, Home and the invitations refetch (a new team or list, a task to answer). */
export function useJoinByLink() {
  const refetch = useRefetchBrowse();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, code }: { kind: 'team' | 'invitation'; code: string }) => tasksApi.joinByLink(kind, code),
    meta: { asksNotifications: always },
    onSettled: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: taskKeys.invitations });
    },
  });
}
