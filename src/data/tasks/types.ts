import type { Id, LocalDate, Version } from '@/core/types';

/** Manual puts new, reopened and moved tasks on top (D85, M60). */
export type SortMode = 'manual' | 'dueDate' | 'important' | 'alphabetical';

/** `private`: only its owner; `shared`: its own members; `team`: in a team (D57). */
export type Sharing = 'private' | 'shared' | 'team';
/** The caller's role: `owner` (the list's, or in a team the team's, D125) or `member`. */
export type TaskListRole = 'owner' | 'member';

/** An item of GET /task-lists: every task list the caller can see, Inbox first, then their own order (D57, D61). */
export interface TaskList {
  id: Id;
  name: string;
  /** "#4A90E2": user data, not a palette color; null: none picked (drawn in the first list color, D124). */
  color: string | null;
  icon: string | null;
  isInbox: boolean;
  sortMode: SortMode;
  showCompleted: boolean;
  isArchived: boolean;
  owner: UserRef;
  team?: TeamRef | null;
  sharing: Sharing;
  role: TaskListRole;
  version: Version;
  openTasks?: number;
  /** Completed tasks in it (GET /task-lists): a list offers Show completed only when there are some. */
  completedTasks?: number;
  /** Tasks on hold in it (D91): its On hold section shows only when there are some. */
  onHoldTasks?: number;
}

/**
 * An item of GET /tags (D60): a tag is a name; the caller's tags are the ones they created plus the ones on tasks they
 * can see. `color` is the caller's own (null: gray); `isOwn`: created or colored by them.
 */
export interface Tag {
  name: string;
  color: string | null;
  isOwn: boolean;
}

/** What a tag rename, merge or delete changes: the caller's tasks, and how many of them other people see too. */
export interface TagChange {
  tasks: number;
  sharedTasks: number;
  taskIds: Id[];
}

/** A task, or a reminder (D110, M114): a title, the user's reminder, notes and a repeat, kept out of every task list. */
export type TaskKind = 'task' | 'reminder';

/** POST /tasks. The title is plain text: `#name` in it is not a tag (D60, M31). */
export interface CreateTaskRequest {
  /** A UUIDv7 the app picks, so the row it shows at once keeps its key (M100). */
  id?: Id;
  /** `reminder`: into the Inbox with its reminder; no list, due date, Important or tags (D110). */
  kind?: TaskKind;
  /** The task list; omitted: the caller's Inbox, created on first need (D59). */
  taskListId?: Id;
  title: string;
  notes?: string;
  dueDate?: LocalDate;
  /** The Important flag; omitted = not important. */
  isImportant?: boolean;
  /** Tag names (at most 10); new names become the caller's tags too. */
  tags?: string[];
  /** The caller's reminder; both or neither. A due date adds none (D110). */
  reminderDate?: LocalDate;
  reminderTime?: string;
  /** A reminder's repeat, from its reminder's date (D110). */
  repeat?: RepeatRequest;
}

// References the UI shows come as objects: id, label and what drawing them needs (D55).

/** A person a task points to; `displayName` is "" (and `avatarColor` null) when their profile can't be read. */
export interface UserRef {
  id: Id;
  displayName: string;
  /** A circle color key (D131); draw with `avatarKey`. */
  avatarColor?: string | null;
}

export interface TeamRef {
  id: Id;
  name: string;
}

/** A task's task list; `team` is set for a team's task list ("Q3 launch · Design"). */
export interface TaskListRef {
  id: Id;
  name: string;
  /** "#4A90E2": user data, not a palette color; null: none picked (drawn in the first list color, D124). */
  color: string | null;
  isInbox: boolean;
  team?: TeamRef | null;
}

/** A tag on a task (D60): its name, and the caller's own color for it (null: gray). */
export interface TagRef {
  name: string;
  color: string | null;
}

export interface Step {
  id: Id;
  title: string;
  isDone: boolean;
}

export type RepeatPattern = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
export type RepeatMode = 'fromDueDate' | 'fromCompletion';
export type DayOfWeek = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';

export interface Repeat {
  pattern: RepeatPattern;
  interval: number;
  daysOfWeek?: DayOfWeek[] | null;
  dayOfMonth?: number | null;
  mode: RepeatMode;
  /** Where completing or skipping it today would move the due date. */
  nextDueDate?: LocalDate | null;
}

/** The caller's own reminder; time "09:00:00". `snoozedUntil`: local "2026-10-28T19:00:00", it rings then instead (D110). */
export interface Reminder {
  date: LocalDate;
  time: string;
  snoozedUntil?: string | null;
}

/** `onHold` (D91): can't go on for now, with a reason; only on shared and team lists. */
export type TaskStatus = 'open' | 'completed' | 'onHold';
/** Declined stays on the task, with the reason, until whoever assigned it decides (D71). */
export type AssignmentStatus = 'pending' | 'accepted' | 'declined';

/**
 * GET /tasks/{id} (TaskResponse); times are UTC ISO-8601. Missing keys are null (the API omits nulls). `taskList` is null
 * for someone who sees the task only as its assignee: `assignedBy` says who it's from (D70).
 */
export interface Task {
  id: Id;
  kind: TaskKind;
  taskList: TaskListRef | null;
  title: string;
  notes?: string | null;
  isImportant: boolean;
  dueDate?: LocalDate | null;
  repeat?: Repeat | null;
  reminder?: Reminder | null;
  status: TaskStatus;
  completedAt?: string | null;
  completedBy?: UserRef | null;
  assignee?: UserRef | null;
  assignmentStatus?: AssignmentStatus | null;
  assignedBy?: UserRef | null;
  declineReason?: string | null;
  /** Completed by its assignee for the caller, who hasn't confirmed it yet (D71). */
  awaitsConfirmation: boolean;
  confirmedAt?: string | null;
  confirmedBy?: UserRef | null;
  /** Given by email to someone without an account yet (D70); only for those who see the list. */
  invitedEmail?: string | null;
  steps: Step[];
  tags: TagRef[];
  createdAt: string;
  createdBy?: UserRef | null;
  updatedAt?: string | null;
  updatedBy?: UserRef | null;
  version: Version;
  /** On hold (D91): why, until when, who paused it and when, who is told to resume it. */
  holdReason?: string | null;
  holdUntil?: LocalDate | null;
  heldBy?: UserRef | null;
  heldAt?: string | null;
  resumer?: UserRef | null;
  /** Its comments (D92): the thread shows on a shared task or one that has some. */
  commentCount?: number;
}

/** A task in a list (TaskSummaryResponse): enough for one row. `taskList`, `declineReason`, `awaitsConfirmation`, `invitedEmail`: as on Task. */
export interface TaskSummary {
  id: Id;
  kind: TaskKind;
  taskList: TaskListRef | null;
  title: string;
  hasNotes: boolean;
  isImportant: boolean;
  dueDate: LocalDate | null;
  repeats: boolean;
  status: TaskStatus;
  completedAt: string | null;
  assignee?: UserRef | null;
  assignmentStatus: AssignmentStatus | null;
  assignedBy?: UserRef | null;
  declineReason?: string | null;
  awaitsConfirmation: boolean;
  invitedEmail?: string | null;
  stepsDone: number;
  stepsTotal: number;
  tags: TagRef[];
  version: Version;
  /** The caller's own reminder (D67): the Today tab shows its time. */
  reminder?: Reminder | null;
  /** On hold (D91): why it waits, until when, who can resume it. */
  holdReason?: string | null;
  holdUntil?: LocalDate | null;
  resumer?: UserRef | null;
  /** Its comments (D92), shown on the row. */
  commentCount?: number;
  /** The assignee who gave it back, for whoever had given it: Home's follow-up (D100). */
  droppedBy?: UserRef | null;
}

/** GET /search's two sections (D115): open (on hold included) or completed. */
export type SearchStatus = 'open' | 'completed';

/** Where a result's words were found when not all in its title (D115); `text`: the step, or a piece of the notes or comment. */
export interface SearchMatch {
  in: 'tag' | 'step' | 'notes' | 'comment';
  text?: string;
}

export interface SearchResult {
  task: TaskSummary;
  match?: SearchMatch;
}

/** A page of results; `total` (every match) on the first page only. */
export interface SearchPage {
  items: SearchResult[];
  nextCursor: string | null;
  total: number | null;
}

/** GET /tasks (D51, D52): a keyset page; `total` on the first page only. */
export interface TaskPage {
  items: TaskSummary[];
  nextCursor: string | null;
  total: number | null;
}

export type DueFilter = 'overdue' | 'today' | 'upcoming' | 'none';

/**
 * GET /tasks (D51, D61): everything the caller can see unless narrowed by `taskListId` or `teamId`; `mine` keeps the
 * caller's own tasks (Inbox, private task lists, assigned to them). Filters combine with AND.
 */
export interface TaskFilter {
  /** `reminder` (D110): the user's reminders, soonest first, whole; `dueFrom`/`dueTo` bound the reminder's date. */
  kind?: TaskKind;
  taskListId?: Id;
  teamId?: Id;
  mine?: boolean;
  status?: TaskStatus;
  important?: boolean;
  due?: DueFilter[];
  dueFrom?: LocalDate;
  dueTo?: LocalDate;
  /** A tag name. */
  tag?: string;
  /** 'me', 'none' or a user id. */
  assignee?: string;
  assignment?: AssignmentStatus;
  /** Tasks the caller gave someone else (D88), open and completed ones waiting for their confirmation. */
  assignedBy?: 'me';
  /** `taskList` (default with taskListId): open tasks in its own order, whole; completed newest first, paged. */
  sort?: 'due' | 'created' | 'taskList';
  limit?: number;
}

/** How a task repeats; interval 1 and "from the due date" when omitted. A repeat needs a due date. */
export interface RepeatRequest {
  pattern: RepeatPattern;
  interval?: number;
  daysOfWeek?: DayOfWeek[];
  dayOfMonth?: number;
  mode?: RepeatMode;
}

/** PATCH /tasks/{id}: only what is sent changes, in one transaction (D56); null clears. */
export interface UpdateTaskRequest {
  title?: string;
  notes?: string | null;
  dueDate?: LocalDate | null;
  isImportant?: boolean;
  repeat?: RepeatRequest | null;
  /** Another task list the caller can see. */
  taskListId?: Id;
  /** The caller's reminder ("HH:mm"); null removes it. With a first due date it replaces the automatic 9:00 one. */
  reminder?: { date: LocalDate; time: string } | null;
  /** Tag names, exactly these; new names are created. */
  tags?: string[];
  /** The steps in order, exactly these: with an id kept, without one new, missing ones deleted. */
  steps?: { id?: Id; title: string; isDone: boolean }[];
}

/** An item of GET /recently-deleted (D54): restore it with its version as If-Match. Times are UTC ISO-8601. */
export interface DeletedItem {
  kind: 'task' | 'taskList' | 'team';
  id: Id;
  name: string;
  deletedAt: string;
  restorableUntil: string;
  canRestore: boolean;
  version: Version;
  taskListId?: Id | null;
  /** The tasks a task list takes with it. */
  taskCount?: number | null;
}

/**
 * An invitation waiting for the caller (GET /invitations, D67): a team's (`teamId`) or a task list's (`taskListId`),
 * who invited them, the people in it, and its open tasks (a task list) or lists (a team).
 */
export interface MyInvitation {
  id: Id;
  teamId?: Id | null;
  taskListId?: Id | null;
  name: string;
  invitedBy?: UserRef | null;
  people: number;
  openTasks?: number | null;
  lists?: number | null;
  /** UTC ISO-8601. */
  expiresAt: string;
  /** What joining gives (D126); `guest`: one list of a team. */
  role: 'owner' | 'member' | 'guest';
}

/** Home's task sections (GET /home/{section}, D67, D86). */
export type HomeSection = 'to-answer' | 'follow-up' | 'overdue' | 'today' | 'done-today' | 'important' | 'inbox' | 'holds';

/** GET /home's numbers (D107): one aggregate over the open tasks the caller can see. Late: due before today. */
/** A team's page (GET /teams/{id}/summary, D123): its open tasks and how many are late, due this week, with nobody, the user's. */
export interface TeamSummary {
  open: number;
  late: number;
  thisWeek: number;
  unassigned: number;
  yours: number;
}

export interface HomeCounts {
  /** Due today, or the caller's reminder today and not due before. */
  today: number;
  /** Today's scope, completed (D86): "3 of 9 done" with `today`. */
  doneToday: number;
  overdue: number;
  /** The oldest overdue due date. */
  overdueSince: LocalDate | null;
  /** The caller's own flagged tasks (`mine`, D61). */
  important: number;
  /** Important's overdue, today's and coming up (next 7 days): its row's line (M105). */
  importantOverdue: number;
  importantToday: number;
  importantComingUp: number;
  /** Every open task in the Personal list (D101). */
  personal: number;
  personalOverdue: number;
  personalToday: number;
  personalComingUp: number;
  /** Open tasks with the caller's reminder from today through today + 6 (for older clients; Home uses `reminders`). */
  remindersNext7Days: number;
  /** Every reminder Home › Reminders lists: from today on, and those that rang and aren't done; a repeating one once (D130). */
  reminders: number;
  /** The earliest reminder from today on. */
  nextReminder: LocalDate | null;
  /** Open tasks the caller gave someone else, pending or accepted (declined ones are requests). */
  assignedByMe: number;
  assignedByMeLate: number;
  /** Open tasks assigned to the caller and accepted, self-assigned included (pending ones are requests). */
  assignedToMe: number;
  assignedToMeLate: number;
  /** Every open task the caller can see; 0 with no requests is a first day. */
  openTotal: number;
}

/** What waits on the caller, up to 20 rows in all (Home shows 3; Activity reads them all, M58), and how many in all. */
export interface HomeRequests {
  invitations: MyInvitation[];
  toAnswer: TaskSummary[];
  /** Tasks the caller assigned that were declined or dropped (D100), or completed and wait for them to confirm (D71). */
  followUp: TaskSummary[];
  /** Tasks on hold whose Until has come, for the caller to resume (D91). */
  holds: TaskSummary[];
  total: number;
}

/** GET /home (D107, M105): Home's numbers, its requests and the next reminder today (the header's line). */
export interface Home {
  counts: HomeCounts;
  requests: HomeRequests;
  next: { taskId: Id; title: string; time: string } | null;
}

export type TeamRole = 'owner' | 'member';

/** An item of GET /teams: a team the caller is in; `role` is theirs, `members` how many people (D57). */
export interface Team {
  id: Id;
  name: string;
  owner: UserRef;
  role: TeamRole;
  members: number;
  version: Version;
}

/**
 * Someone who sees a team or a task list (GET …/members). `role`: owner or member. `isGuest`: in a team's
 * task list without being in the team; `isOutsider`: from another account.
 */
/** Someone to pick without an email (GET /people, D89): `via` a list or team you share; `colleague` in your company. */
export interface Person {
  id: Id;
  displayName: string;
  avatarColor?: string | null;
  email: string;
  via: string | null;
  colleague: boolean;
  /** Already in the list or team being invited to (`members`, D128). */
  member?: boolean;
}

export interface Member {
  userId: Id;
  displayName: string;
  avatarColor?: string | null;
  email: string;
  role: TeamRole;
  isGuest: boolean;
  isOutsider: boolean;
  joinedAt: string;
  /** Workload (D90, M79): open tasks assigned to them in the team's lists (or the list without a team), and those overdue. */
  openTasks: number;
  overdueTasks: number;
}

/** An open invitation, as the people who invite see it (GET …/invitations). UTC ISO-8601. */
export interface OpenInvitation {
  id: Id;
  teamId?: Id | null;
  taskListId?: Id | null;
  email: string;
  expiresAt: string;
  invitedBy?: Id | null;
  /** Whom it's for, when the email has an account: Invited shows their name. */
  invitee?: UserRef | null;
  /** What joining gives (D126). */
  role: TeamRole;
  /** App-only: on its way (M116); a new one's `id` is its Idempotency-Key until the API answers. */
  sending?: boolean;
}

/** Whose people: a team's or a task list's. */
export type MembersOf = { kind: 'team' | 'taskList'; id: Id };

/** POST /task-lists: private, or in a team the caller is in. */
export interface CreateTaskListRequest {
  name: string;
  /** Omitted or null: no color (D124). */
  color?: string | null;
  teamId?: Id;
  /** Omitted: manual (D106). */
  sortMode?: SortMode;
}

/** PATCH /task-lists/{id}: only what is sent changes. */
export interface UpdateTaskListRequest {
  name?: string;
  /** null clears it (D124). */
  color?: string | null;
  sortMode?: SortMode;
  showCompleted?: boolean;
}

/** One of the caller's upcoming reminders (GET /me/reminders, D11): what the device schedules. Time "HH:mm:ss". */
export interface MyReminder {
  taskId: Id;
  taskListId: Id;
  kind: TaskKind;
  title: string;
  dueDate?: LocalDate | null;
  date: LocalDate;
  time: string;
  snoozedUntil?: string | null;
  repeats: boolean;
}

/** API limits (TaskLimits.cs). */
export const taskLimits = { titleMax: 500, notesMax: 10_000, stepTitleMax: 500, stepsMax: 100, declineReasonMax: 500, taskListNameMax: 100, commentMax: 2_000 } as const;


/**
 * A comment on a task (D92). `body` keeps mentions as `@{userId}` tokens, named in `mentions`; `canEdit`: the user wrote
 * it; `canDelete`: wrote it, or manages the list. Times are UTC.
 */
export interface Comment {
  id: Id;
  author: UserRef;
  body: string;
  mentions: UserRef[];
  createdAt: string;
  editedAt?: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

/** A team's invite link (D95), for its Owners. */
export interface InviteLink {
  url: string;
  code: string;
  expiresAt: string;
}

/**
 * What a link opens, before joining (D95): a team (its invite link or an email), a list or a task given by email. Never
 * who the members are. `email`: the address an invitation went to; `member`: the user is already in it.
 */
export interface LinkPreview {
  kind: 'team' | 'taskList' | 'task';
  teamId?: Id | null;
  taskListId?: Id | null;
  taskId?: Id | null;
  name: string;
  invitedBy?: string | null;
  people?: number | null;
  lists?: number | null;
  openTasks?: number | null;
  expiresAt: string;
  email?: string | null;
  member: boolean;
}

/** What changed on a task (D94). */
export type HistoryKind =
  | 'created' | 'renamed' | 'dueChanged' | 'importance' | 'moved' | 'assigned' | 'accepted' | 'declined' | 'completed' | 'reopened'
  | 'skipped' | 'confirmed' | 'held' | 'resumed' | 'deleted' | 'restored' | 'notesEdited' | 'stepsEdited' | 'tagsEdited'
  | 'assigneeLeft' | 'assigneeDeactivated';

/**
 * One change to a task (GET /tasks/{id}/history, D94). `actor` null: nobody did it by hand. `from`/`to` as stored (titles,
 * yyyy-MM-dd, "true"/"false", ids); `fromLabel`/`toLabel` a list's name then (null: the Inbox); `fromUser`/`toUser` the
 * people of an assignment. The app words it.
 */
export interface HistoryEntry {
  id: Id;
  actor?: UserRef | null;
  kind: HistoryKind;
  from?: string | null;
  to?: string | null;
  fromLabel?: string | null;
  toLabel?: string | null;
  fromUser?: UserRef | null;
  toUser?: UserRef | null;
  details?: string | null;
  at: string;
}

export interface HistoryPage {
  items: HistoryEntry[];
  nextCursor: string | null;
}

/** GET /tasks/{id}/comments: newest first, keyset-paged. */
export interface CommentsPage {
  items: Comment[];
  nextCursor: string | null;
}

/**
 * Someone picked by email (D70), before Save: a UserRef whose id is `email:` and the address, so drafts and pickers treat
 * them like anyone else. `assignTarget` turns an id back into what POST :assign takes.
 */
export const emailAssignee = (email: string): UserRef => ({ id: `email:${email}`, displayName: email });
export const isEmailAssignee = (id: string | null | undefined): boolean => !!id?.startsWith('email:');
export const assignTarget = (id: string): string | { email: string } => (isEmailAssignee(id) ? { email: id.slice(6) } : id);
