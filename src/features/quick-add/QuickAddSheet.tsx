import { Feather } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { nowIn } from '@/core/dates/localDate';
import type { ReminderChoice } from '@/core/dates/reminders';
import type { LocalDate } from '@/core/types';
import { isReadable } from '@/core/validation/rules';
import { useMe } from '@/data/tenancy/queries';
import { newTaskId, useCreateTask } from '@/data/tasks/mutations';
import { useAssignableTaskLists, useTaskLists, useTags } from '@/data/tasks/queries';
import { emailAssignee, isEmailAssignee, taskLimits, type UserRef } from '@/data/tasks/types';
import { useSessionStore } from '@/shared/session/sessionStore';
import { AssigneePicker, Avatar, givesOutside, PeoplePicker, TaskListIcon, TaskListPicker, DatePicker, ReminderIcon, sortByRecent, StarIcon, TagPicker, TagsRow, useRecentTags, type TagItem } from '@/shared/components';
import { useDateLabels } from '@/shared/hooks/useDateLabels';
import { ClearButton, FieldError, ListRow, Sheet, Text, useMissing, useTheme, useToast, warnHaptic, type SheetProps } from '@/shared/ui';

import { NotesPage } from './NotesPage';
import { QuickAddBar, type BarItem } from './QuickAddBar';
import { useQuickAdd } from '@/shared/quickAdd/quickAddStore';

type Page = 'form' | 'taskList' | 'person' | 'assignee' | 'tags' | 'due' | 'reminder' | 'notes';

interface Draft {
  title: string;
  notes: string;
  /** Undefined: the Inbox. */
  taskListId?: string;
  /** The Important flag (a bar icon toggles it, no page). */
  isImportant: boolean;
  dueDate?: LocalDate;
  reminder: ReminderChoice;
  /** Picked in the Tags page; sent as `tags` (names; new ones become the user's). The title is plain text (M31). */
  tags: string[];
  /** Who gets it: picked first, then a list they can have it in (M111); assigned right after the task is created. */
  assignee?: UserRef;
}

const EMPTY: Draft = { title: '', notes: '', isImportant: false, reminder: null, tags: [] };
const NO_NAMES: string[] = [];
/** The Inbox's mark before the task lists arrive. */
const INBOX = { isInbox: true, color: '' };

/**
 * Quick add (06-mobile.md, M14, M15): the full form in a sheet, the same from every tab and from a list's Add a task,
 * where it starts on that list (M103).
 * The form is a summary (Task list, then a row per set field, each with ✕) with a bottom icon bar (M18)
 * that sets them. The pickers, Reminder and Notes are pages inside the same sheet. Add closes the sheet at once and the task shows in its lists (M100), saved by POST /tasks.
 */
export function QuickAddSheet({ onOpenTask }: { onOpenTask(taskId: string): void }) {
  const session = useQuickAdd((s) => s.session);
  return <QuickAddForm key={session} onOpenTask={onOpenTask} />;   // a new form (empty draft, no old error) every time it opens
}

function QuickAddForm({ onOpenTask }: { onOpenTask(taskId: string): void }) {
  const { t } = useTranslation();
  const { colors, space, type } = useTheme();
  const open = useQuickAdd((s) => s.open);
  const hide = useQuickAdd((s) => s.hide);

  const me = useMe().data;
  const userId = useSessionStore((s) => s.userId);
  const taskListsQuery = useTaskLists();
  const tagsQuery = useTags();
  const taskLists = taskListsQuery.data ?? [];
  const myTags = tagsQuery.data ?? [];
  const recent = useRecentTags((s) => (userId ? s.byUser[userId] : undefined)) ?? NO_NAMES;
  const create = useCreateTask();

  const startTitle = useQuickAdd((s) => s.title);
  const startDue = useQuickAdd((s) => s.dueDate);
  const startList = useQuickAdd((s) => s.taskListId);
  const startImportant = useQuickAdd((s) => s.important);
  const startAssign = useQuickAdd((s) => s.assign);
  const [draft, setDraft] = useState<Draft>(() => ({ ...EMPTY, title: startTitle ?? '', dueDate: startDue, taskListId: startList, isImportant: !!startImportant }));
  const [page, setPage] = useState<Page>(startAssign ? 'person' : 'form');
  // The title has the keyboard at once (M104); once a page has opened, coming back doesn't raise it again.
  const [focusTitle, setFocusTitle] = useState(!startAssign);
  const titleInput = useRef<TextInputInstance>(null);
  const [unreadable, setUnreadable] = useState(false);   // shown until the title has a letter, number or emoji (M124)
  const missing = useMissing();
  const [beforePage, setBeforePage] = useState<Draft>(draft);   // the draft when a page opened: tapping outside restores it
  // "Now" for this Quick add, in the profile's zone; set once the profile is in, so a page never stays blank.
  const [now, setNow] = useState(() => (me ? nowIn(me.timeZone) : null));
  if (!now && me) setNow(nowIn(me.timeZone));

  const update = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));

  const today = now?.date;
  const inbox = taskLists.find((c) => c.isInbox);
  const taskList = taskLists.find((c) => c.id === draft.taskListId) ?? inbox;
  const tags = draft.tags;
  // Person first (M111): 👤 lists people, then List shows only where they can have it. Opened from a list, its people;
  // from Personal, nobody (it's just yours, D109).
  const canAssign = !!taskList && !(startList && taskList.isInbox);
  const assignee = draft.assignee;
  const byEmail = !!assignee && isEmailAssignee(assignee.id);
  const assignable = useAssignableTaskLists(!startList && assignee && !byEmail ? assignee.id : undefined);
  // Someone without an account is in no list yet: only the user's private lists.
  const listsFor = !assignee || startList ? taskLists
    : byEmail ? taskLists.filter((c) => c.sharing === 'private' && !c.isInbox)
    : assignable.data ?? [];
  const listFits = !assignee || !!startList || listsFor.some((c) => c.id === taskList?.id);
  const titleText = draft.title.trim();
  const reminder = draft.reminder;
  const notesText = draft.notes.trim();

  const labels = useDateLabels(today);
  const dayText = labels.day;
  const reminderText = labels.reminder;
  const sortedTags = sortByRecent(myTags, recent);
  const tagItems: TagItem[] = tags.map((n) => sortedTags.find((g) => g.name === n) ?? { name: n, color: null });

  function submit() {
    if (!titleText) {
      missing.flag();
      titleInput.current?.focus();
      return;
    }
    if (!isReadable(titleText)) {
      setUnreadable(true);
      warnHaptic();
      return;
    }
    if (!listFits) {
      openPage('taskList');
      return;
    }
    const chosen = draft.reminder ?? undefined;
    const id = newTaskId();
    // At once (M100): the task shows in its lists and the sheet closes; an error comes as a toast, or Can't connect's Try again.
    create.mutate(
      {
        id,
        body: {
          taskListId: taskList?.id,
          title: titleText,
          tags: tags.length ? tags : undefined,
          notes: draft.notes.trim() || undefined,
          isImportant: draft.isImportant || undefined,
          dueDate: draft.dueDate,
          reminderDate: chosen?.date,
          reminderTime: chosen?.time,
        },
        assignee: canAssign ? draft.assignee : undefined,
      },
    );
    if (userId) useRecentTags.getState().used(userId, tags);
    hide();
    useQuickAdd.getState().onAdded?.();
    // Where it went and what it has (M125); an error replaces it.
    const where = [
      !taskList || taskList.isInbox ? t('browse.inbox') : taskList.name,
      draft.dueDate && dayText(draft.dueDate),
      draft.isImportant && t('quickAdd.fields.important'),
      chosen && t('quickAdd.addedReminder', { when: reminderText(chosen) }),
      ...tags.map((n) => `#${n}`),
    ].filter(Boolean).join(' · ');
    useToast.getState().show({ message: t('quickAdd.added', { where }), action: { label: t('quickAdd.view'), onPress: () => onOpenTask(id) } });
  }

  const toggleTag = (name: string) => update({ tags: draft.tags.includes(name) ? draft.tags.filter((n) => n !== name) : [...draft.tags, name] });

  const clearTags = () => update({ tags: [] });

  const openPage = (next: Exclude<Page, 'form'>) => {
    Keyboard.dismiss();   // pages with nothing to type close the keyboard (M30); Notes brings it back for its own field
    setFocusTitle(false);
    setBeforePage(draft);
    setPage(next);
  };
  /** Tapping outside a page: drop what changed on it (a quick choice has already returned to the form). */
  const discardPage = () => {
    setDraft(beforePage);
    setPage('form');
  };

  const pick = (changes: Partial<Draft>) => {
    update(changes);
    setPage('form');
  };

  // Back from List without a list they can have it in drops the person.
  const back = { icon: 'chevron-left' as const, label: t('quickAdd.task'), onPress: () => { if (page === 'taskList' && !listFits) update({ assignee: undefined }); setPage('form'); } };
  const titles: Record<Exclude<Page, 'form'>, string> = {
    taskList: t('quickAdd.fields.taskList'),
    tags: t('quickAdd.fields.tags'),
    due: t('quickAdd.fields.dueDate'),
    reminder: t('quickAdd.fields.reminder'),
    assignee: t('quickAdd.fields.assignee'),
    person: t('quickAdd.fields.assignee'),
    notes: t('quickAdd.fields.notes'),
  };
  const header: Pick<SheetProps, 'title' | 'left' | 'right'> =
    page === 'form'
      ? { title: t('quickAdd.title'), left: { label: t('quickAdd.cancel'), onPress: hide }, right: { label: t('quickAdd.submit'), emphasis: true, onPress: submit } }
      : { title: titles[page], left: back };

  const barItems: BarItem[] = [
    { key: 'important', icon: 'star', label: t('quickAdd.fields.important'), value: draft.isImportant ? t('quickAdd.on') : undefined, warn: true, onPress: () => update({ isImportant: !draft.isImportant }) },
    { key: 'due', icon: 'calendar', label: t('quickAdd.fields.dueDate'), value: draft.dueDate && dayText(draft.dueDate), onPress: () => openPage('due') },
    { key: 'reminder', icon: 'reminder', label: t('quickAdd.fields.reminder'), value: reminder ? reminderText(reminder) : undefined, onPress: () => openPage('reminder') },
    ...(canAssign ? [{ key: 'assignee', icon: 'user' as const, label: t('quickAdd.fields.assignee'), value: draft.assignee?.displayName, onPress: () => openPage(startList ? 'assignee' : 'person') }] : []),
    { key: 'tags', icon: 'tag', label: t('quickAdd.fields.tags'), value: tags.length ? tags.join(', ') : undefined, onPress: () => openPage('tags') },
    { key: 'notes', icon: 'align-left', label: t('quickAdd.fields.notes'), value: notesText ? notesText.slice(0, 80) : undefined, onPress: () => openPage('notes') },
  ];

  return (
    // The form fits its rows (M29); its pages are the large size (M28).
    <Sheet visible={open} size={page === 'form' ? 'fit' : 'large'} onDismiss={page === 'form' ? hide : () => setPage('form')} onBackdropPress={page === 'form' ? hide : discardPage} dismissLabel={t('quickAdd.close')} {...header} footer={page === 'form' ? <QuickAddBar items={barItems} /> : undefined}>
      {/* Full sheet width (a ScrollView clips its children), padded inside, so the divider reaches the edges. */}
      {page === 'form' && (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          bounces={false}
          style={[styles.summary, { marginHorizontal: -space.lg }]}
          contentContainerStyle={{ paddingHorizontal: space.lg }}
        >
          <Animated.View style={[styles.titleRow, missing.shakeStyle]}>
            <TextInput
            ref={titleInput}
            autoFocus={focusTitle}
            value={draft.title}
            onChangeText={(title) => update({ title })}
            placeholder={t('quickAdd.placeholder')}
            placeholderTextColor={colors.ink3}
            selectionColor={colors.accent}
            accessibilityLabel={t('quickAdd.fields.title')}
            multiline
            submitBehavior="blurAndSubmit"
            onSubmitEditing={submit}   // Return adds and closes, like Add (M104); a blank title is marked as missing (M176)
            maxLength={taskLimits.titleMax}
            returnKeyType="done"
            style={[styles.title, { fontFamily: type.headline.fontFamily, fontSize: type.headline.fontSize, color: colors.heading }]}
            />
            {draft.title.length > 0 && (
              <ClearButton
                size={20}
                onPress={() => {
                  update({ title: '' });
                  titleInput.current?.focus();
                }}
                accessibilityLabel={t('quickAdd.clearTitle')}
                style={styles.clearTitle}
              />
            )}
          </Animated.View>
          {missing.missed && !titleText && <FieldError text={t('quickAdd.needsTitle')} />}
          {unreadable && titleText && !isReadable(titleText) && <FieldError text={t('common.unreadable')} />}

          <View style={[styles.divider, { backgroundColor: colors.line, marginHorizontal: -space.lg }]} />

          <View>
            {/* Opened from a list, the task goes there: no List row (M103). */}
            {!startList && (
              <ListRow
                label={t('quickAdd.fields.taskList')}
                icon={<TaskListIcon taskList={taskList ?? INBOX} />}
                value={<Text variant="bodyMedium" color="accent">{!taskList || taskList.isInbox ? t('taskLists.inbox') : taskList.name}</Text>}
                onPress={() => openPage('taskList')}
              />
            )}
            {canAssign && draft.assignee && (
              <ListRow
                label={t('quickAdd.fields.assignee')}
                icon={<Avatar name={draft.assignee.displayName} color={draft.assignee.avatarColor} size={22} />}
                value={<Text variant="bodyMedium" color="accent" numberOfLines={1}>{draft.assignee.id === userId ? t('assign.meShort') : draft.assignee.displayName}</Text>}
                onPress={() => openPage(startList ? 'assignee' : 'person')}
                onClear={() => update({ assignee: undefined })}
                clearLabel={t('assign.unassign')}
              />
            )}
            {draft.isImportant && (
              <ListRow
                label={t('quickAdd.fields.important')}
                icon={<StarIcon size={20} color={colors.warn} filled />}
                strong
                onPress={() => update({ isImportant: false })}
                onClear={() => update({ isImportant: false })}
                clearLabel={t('quickAdd.clearImportant')}
              />
            )}
            {draft.dueDate && (
              <ListRow
                label={t('quickAdd.fields.dueDate')}
                icon={<Feather name="calendar" size={20} color={colors.accent} />}
                value={<Text variant="bodyMedium" color="accent">{dayText(draft.dueDate)}</Text>}
                onPress={() => openPage('due')}
                onClear={() => update({ dueDate: undefined })}
                clearLabel={t('quickAdd.clearDue')}
              />
            )}
            {reminder && (
              <ListRow
                label={t('quickAdd.fields.reminder')}
                icon={<ReminderIcon color={colors.accent} />}
                value={<Text variant="bodyMedium" color="accent">{reminderText(reminder)}</Text>}
                onPress={() => openPage('reminder')}
                onClear={() => update({ reminder: null })}
                clearLabel={t('reminders.remove')}
              />
            )}
            {tags.length > 0 && <TagsRow tags={tagItems} onPress={() => openPage('tags')} onClear={clearTags} />}
            {notesText.length > 0 && (
              <ListRow
                label={t('quickAdd.fields.notes')}
                icon={<Feather name="align-left" size={20} color={colors.ink3} />}
                detail={notesText}
                onPress={() => openPage('notes')}
                onClear={() => update({ notes: '' })}
                clearLabel={t('quickAdd.clearNotes')}
                divider={false}
              />
            )}
          </View>
        </ScrollView>
      )}

      {page === 'taskList' && (
        <TaskListPicker
          taskLists={listsFor}
          loading={taskListsQuery.isPending || (!!assignee && !byEmail && !startList && assignable.isPending)}
          selectedId={listFits ? taskList?.id : undefined}
          note={assignee && !startList ? t('quickAdd.listsFor', { name: assignee.displayName.split(' ')[0] }) : undefined}
          onPick={(c) => pick({ taskListId: c.id })}
        />
      )}

      {page === 'person' && (
        <ScrollView keyboardShouldPersistTaps="handled">
          <PeoplePicker
            exclude={assignee && !byEmail ? [assignee.id] : []}
            emailLabel={t('people.giveByEmail')}
            onPickPerson={(p) => { update({ assignee: { id: p.id, displayName: p.displayName, avatarColor: p.avatarColor } }); setPage('taskList'); }}
            onEmail={(email) => { update({ assignee: emailAssignee(email) }); setPage('taskList'); }}
          />
        </ScrollView>
      )}

      {page === 'assignee' && taskList && userId && (
        <AssigneePicker taskListId={taskList.id} canGiveOutside={givesOutside(taskList, userId)} meId={userId} selected={draft.assignee ?? null} status={draft.assignee ? (draft.assignee.id === userId ? 'accepted' : 'pending') : null} onPick={(assignee) => pick({ assignee: assignee ?? undefined })} />
      )}

      {page === 'notes' && <NotesPage value={draft.notes} onChange={(notes) => update({ notes })} />}

      {page === 'tags' && <TagPicker tags={sortedTags} loading={tagsQuery.isPending} selected={tagItems} onToggle={toggleTag} />}

      {page === 'due' && today && (
        <DatePicker kind="due" today={today} value={draft.dueDate ?? null} onPick={(dueDate) => pick({ dueDate })} onSet={(dueDate) => pick({ dueDate })} />
      )}

      {page === 'reminder' && now && (
        <DatePicker kind="reminder" now={now} due={draft.dueDate} value={reminder} onPick={(at) => pick({ reminder: at })} onSet={(at) => pick({ reminder: at })} />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // Font and size only on inputs: a lineHeight on an iOS TextInput clips descenders.
  title: { flex: 1, paddingTop: 8, paddingBottom: 16, paddingHorizontal: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  /** ClearButton's negative vertical margin is for rows; the title keeps its own height. */
  clearTitle: { marginVertical: 0 },
  summary: { flexShrink: 1 },
  /** Full-width hairline under the title, like the one on top of the bar. */
  divider: { height: StyleSheet.hairlineWidth },
});
