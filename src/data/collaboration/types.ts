import type { Id, IsoDateTime, LocalTime } from '@/core/types';

/** What happened; the app words it in the reader's language (product: Notifications). */
export type NotificationKind =
  | 'assigned'
  | 'reassigned'
  | 'unassigned'
  | 'assignmentAccepted'
  | 'assignmentRejected'
  | 'assignmentDropped'
  | 'taskCompleted'
  | 'taskMoved'
  | 'taskRescheduled'
  | 'invited'
  | 'invitationAccepted'
  | 'removed'
  | 'roleChanged'
  | 'ownershipReceived'
  | 'assignmentCompleted'
  | 'taskDeleted'
  | 'taskHeld'
  | 'taskResumed'
  | 'commented'
  | 'mentioned'
  | 'joinedByLink'
  | 'invitationDeclined'
  | 'reminderDue';

/**
 * One notification (GET /notifications). Names are read when listed, so a renamed task shows its current title;
 * `subject` is the team's or task list's name as it was. `details`: a reject reason, a new due date, a role or a comment's start.
 */
export interface Notification {
  id: Id;
  kind: NotificationKind;
  teamId?: Id | null;
  taskListId?: Id | null;
  subject?: string | null;
  taskId?: Id | null;
  taskTitle?: string | null;
  actorId: Id;
  actorName?: string | null;
  otherUserId?: Id | null;
  otherUserName?: string | null;
  details?: string | null;
  /** Commented, Mentioned (D92): the comment, where the task opens. */
  commentId?: Id | null;
  createdAt: IsoDateTime;
  readAt?: IsoDateTime | null;
}

export interface NotificationsPage {
  items: Notification[];
  nextCursor: string | null;
}

/** Me › Notifications (D97): a push switch per group and quiet hours ("HH:mm" in the profile's time zone), the same on every device. */
export interface NotificationSettings {
  assignedToYou: boolean;
  answers: boolean;
  invitations: boolean;
  onHold: boolean;
  comments: boolean;
  mentions: boolean;
  quietHours: boolean;
  quietFrom: LocalTime;
  quietTo: LocalTime;
}

/** The push switches, in Me's order. */
export const PUSH_GROUPS = ['assignedToYou', 'answers', 'invitations', 'onHold', 'comments', 'mentions'] as const;
export type PushGroup = (typeof PUSH_GROUPS)[number];
