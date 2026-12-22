import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { addDays, nowIn } from '@/core/dates/localDate';
import { firstRing, repeatBodyOf, ruleOf, type ReminderRule } from '@/core/dates/reminderRule';
import { quickReminders, snoozeUntil, type SnoozeId } from '@/core/dates/reminders';
import type { LocalDate, LocalTime } from '@/core/types';
import { isReadable } from '@/core/validation/rules';
import { newTaskId, useCreateTask, useDeleteTask, useReminderActions } from '@/data/tasks/mutations';
import { useTask } from '@/data/tasks/queries';
import { taskLimits, type Task } from '@/data/tasks/types';
import { useMe } from '@/data/tenancy/queries';
import { useDateLabels } from '@/shared/hooks/useDateLabels';
import { useReminderText } from '@/shared/hooks/useReminderText';
import { toastError } from '@/shared/i18n/errors';
import { runReminderAction } from '@/shared/notifications/reminderActions';
import { useReminderSheet } from '@/shared/quickAdd/reminderSheetStore';
import { Button, ClearButton, confirm, FieldError, ListRow, PickGrid, SectionLabel, Sheet, SkeletonRow, Text, useMissing, useTheme, useToast, warnHaptic, type SheetProps } from '@/shared/ui';

import { RemindMePage } from './RemindMePage';

type Page = 'form' | 'when';

interface Draft {
  title: string;
  notes: string;
  rule: ReminderRule | null;
}

const once = (date: LocalDate, time: LocalTime): ReminderRule => ruleOf({ date, time }, null);

/**
 * The Reminder sheet (06-mobile.md, M114, M163, D110): "remind me to X at Y". A title, Remind me as one choice in
 * four tiles, each its name and time (In 1 hour, This evening or Tonight, Tomorrow, then Custom, which opens the Remind
 * me page and then shows the rule, M166) and “+ Add notes” (M168); nothing else. From the +'s Reminder it adds one, shown at once (M100); from a reminder's row it edits it, with Make it a
 * task and Delete. One that has rung and isn't done opens on Done and Snooze first, with Edit for the form (M175).
 */
export function ReminderSheet() {
  const session = useReminderSheet((s) => s.session);
  const taskId = useReminderSheet((s) => s.taskId);
  return taskId ? <EditReminder key={session} taskId={taskId} /> : <ReminderForm key={session} />;
}

function EditReminder({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const open = useReminderSheet((s) => s.open);
  const hide = useReminderSheet((s) => s.hide);
  const task = useTask(taskId);
  const me = useMe().data;
  const [editing, setEditing] = useState(false);
  // Decided once, on fresh data (M177): a refetch never swaps Done and Snooze for the form while the sheet is open.
  const [rang, setRang] = useState<boolean | null>(null);
  if (rang === null && task.data && me && !task.isFetching) setRang(hasRung(task.data, me.timeZone));
  if (task.data && me && rang !== null) return rang && !editing ? <RangReminder task={task.data} timeZone={me.timeZone} onEdit={() => setEditing(true)} /> : <ReminderForm task={task.data} />;
  return (
    <Sheet visible={open} size="fit" onDismiss={hide} dismissLabel={t('quickAdd.close')} title={t('reminders.edit')} left={{ label: t('quickAdd.cancel'), onPress: hide }}>
      <View>{[70, 55].map((w) => <SkeletonRow key={w} width={w} />)}</View>
    </Sheet>
  );
}

/** When it rings now, local "YYYY-MM-DDTHH:mm": its snooze, else its date and time. */
const ringsAt = (task: Task) => task.reminder && (task.reminder.snoozedUntil?.slice(0, 16) ?? `${task.reminder.date}T${task.reminder.time.slice(0, 5)}`);

function hasRung(task: Task, timeZone: string) {
  const at = ringsAt(task);
  const now = nowIn(timeZone);
  return task.status === 'open' && !!at && at <= `${now.date}T${now.time}`;
}

const SNOOZES: SnoozeId[] = ['tenMinutes', 'oneHour', 'tomorrow'];

/** A reminder that rang (M175): what it is and when, then Done, Snooze's three choices, and Edit for the form. */
function RangReminder({ task, timeZone, onEdit }: { task: Task; timeZone: string; onEdit(): void }) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const queryClient = useQueryClient();
  const open = useReminderSheet((s) => s.open);
  const hide = useReminderSheet((s) => s.hide);
  const now = nowIn(timeZone);
  const labels = useDateLabels(now.date);
  const at = ringsAt(task)!;
  const rang = at.slice(0, 10) === now.date ? labels.time(at.slice(11)) : labels.reminder({ date: at.slice(0, 10), time: at.slice(11) });

  const act = (action: 'done' | SnoozeId) => {
    hide();
    if (action === 'done') useToast.getState().show({ message: t('reminders.done'), check: true });
    else {
      const until = snoozeUntil(action, now);
      useToast.getState().show({ message: t('reminders.snoozed', { time: until.slice(0, 10) === now.date ? labels.time(until.slice(11, 16)) : labels.reminder({ date: until.slice(0, 10), time: until.slice(11, 16) }) }) });
    }
    runReminderAction(action, task.id, queryClient, task.reminder?.date).catch(toastError);
  };

  return (
    <Sheet visible={open} size="fit" onDismiss={hide} dismissLabel={t('quickAdd.close')} title={t('reminders.reminder')} left={{ label: t('quickAdd.close'), onPress: hide }} right={{ label: t('reminders.editLink'), onPress: onEdit }}>
      <View style={{ gap: space.md, paddingBottom: space.md }}>
        <View style={{ gap: space.xs }}>
          <Text variant="headline" color="heading">{task.title}</Text>
          <Text variant="subhead" color="ink2">{t('reminders.rangAt', { when: rang })}</Text>
          {!!task.notes && <Text variant="body" color="ink2" numberOfLines={4}>{task.notes}</Text>}
        </View>
        <Button title={t('reminders.done')} onPress={() => act('done')} />
        <SectionLabel>{t('reminders.snooze')}</SectionLabel>
        <PickGrid across={3} accessibilityLabel={t('reminders.snooze')} cells={SNOOZES.map((id) => ({ key: id, label: t(id === 'tomorrow' ? 'reminders.tomorrowMorning' : `reminders.${id}`) }))} onPick={(key) => act(key as SnoozeId)} />
      </View>
    </Sheet>
  );
}

function ReminderForm({ task }: { task?: Task }) {
  const { t } = useTranslation();
  const { colors, radius, space, type } = useTheme();
  const open = useReminderSheet((s) => s.open);
  const hide = useReminderSheet((s) => s.hide);
  const me = useMe().data;
  const create = useCreateTask();
  const actions = useReminderActions();
  const remove = useDeleteTask({ toastError: true });

  const [now, setNow] = useState(() => (me ? nowIn(me.timeZone) : null));
  if (!now && me) setNow(nowIn(me.timeZone));
  const start: Draft = {
    title: task?.title ?? '',
    notes: task?.notes ?? '',
    rule: task?.reminder
      ? ruleOf({ date: task.reminder.date, time: task.reminder.time.slice(0, 5) }, task.repeat)
      : null,
  };
  const [draft, setDraft] = useState<Draft>(start);
  const [page, setPage] = useState<Page>('form');
  const [notesOpen, setNotesOpen] = useState(false);
  const [beforePage, setBeforePage] = useState<Draft>(draft);
  const update = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));
  const { describe } = useReminderText(now?.date);
  const labels = useDateLabels(now?.date);

  const title = draft.title.trim();
  const [unreadable, setUnreadable] = useState(false);   // shown until the title has a letter, number or emoji (M124)
  const missing = useMissing();
  const titleInput = useRef<TextInputInstance>(null);

  function submit() {
    // Every missing field is marked at once; the title, first, gets the focus (M176).
    if (!title || !draft.rule) {
      missing.flag();
      if (!title) titleInput.current?.focus();
      else Keyboard.dismiss();
      return;
    }
    if (!isReadable(title)) {
      setUnreadable(true);
      warnHaptic();
      return;
    }
    const rule = draft.rule;
    // A repeating rule's first ring is counted again: time may have passed since Set.
    const date = (rule.often !== 'once' && me && firstRing(rule, nowIn(me.timeZone))) || rule.date;
    const repeat = repeatBodyOf(rule);
    if (!task) {
      create.mutate({ id: newTaskId(), body: { kind: 'reminder', title, notes: draft.notes.trim() || undefined, reminderDate: date, reminderTime: rule.time, repeat: repeat ?? undefined } });
      useToast.getState().show({ message: t('reminders.added') });
    } else {
      const changed = JSON.stringify(rule) !== JSON.stringify(start.rule);
      actions.save.mutate({
        task,
        body: {
          ...(title !== task.title ? { title } : {}),
          ...(draft.notes.trim() !== (task.notes ?? '') ? { notes: draft.notes.trim() || null } : {}),
          ...(changed ? { reminder: { date, time: rule.time }, repeat } : {}),
        },
      });
    }
    hide();
  }

  const makeTask = () => {
    if (!task) return;
    actions.makeTask.mutate(task);
    hide();
  };
  const del = async () => {
    if (!task) return;
    const yes = await confirm({ title: t('reminders.deleteTitle'), message: t('reminders.deleteBody'), confirmLabel: t('common.delete'), cancelLabel: t('common.cancel') });
    if (!yes) return;
    remove.mutate(task);
    hide();
  };

  const openPage = (next: Exclude<Page, 'form'>) => {
    Keyboard.dismiss();
    setBeforePage(draft);
    setPage(next);
  };
  const pick = (changes: Partial<Draft>) => {
    update(changes);
    setPage('form');
  };
  const titles: Record<Exclude<Page, 'form'>, string> = { when: t('reminders.remindMe') };
  const quick = now ? quickReminders(now, true) : [];
  const picked = draft.rule && (quick.find(({ at }) => draft.rule!.often === 'once' && at.date === draft.rule!.date && at.time === draft.rule!.time)?.id ?? 'other');
  const header: Pick<SheetProps, 'title' | 'left' | 'right'> =
    page === 'form'
      ? { title: t(task ? 'reminders.edit' : 'reminders.new'), left: { label: t('quickAdd.cancel'), onPress: hide }, right: { label: t(task ? 'common.save' : 'quickAdd.submit'), emphasis: true, onPress: submit } }
      : { title: titles[page], left: { icon: 'chevron-left', label: t('reminders.reminder'), onPress: () => setPage('form') } };

  return (
    <Sheet visible={open} size={page === 'form' ? 'fit' : 'large'} onDismiss={page === 'form' ? hide : () => setPage('form')} onBackdropPress={page === 'form' ? hide : () => { setDraft(beforePage); setPage('form'); }} dismissLabel={t('quickAdd.close')} {...header}>
      {page === 'form' && (
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={styles.shrink}>
          <Animated.View style={[styles.titleRow, !title && missing.shakeStyle]}>
            <TextInput
              ref={titleInput}
              autoFocus={!task}
              value={draft.title}
              onChangeText={(text) => update({ title: text })}
              placeholder={t('reminders.placeholder')}
              placeholderTextColor={colors.ink3}
              selectionColor={colors.accent}
              accessibilityLabel={t('quickAdd.fields.title')}
              multiline
              submitBehavior="blurAndSubmit"
              onSubmitEditing={submit}
              maxLength={taskLimits.titleMax}
              returnKeyType="done"
              style={[styles.title, { fontFamily: type.headline.fontFamily, fontSize: type.headline.fontSize, color: colors.heading }]}
            />
            {draft.title.length > 0 && <ClearButton size={20} onPress={() => update({ title: '' })} accessibilityLabel={t('quickAdd.clearTitle')} style={styles.clear} />}
          </Animated.View>
          {missing.missed && !title && <FieldError text={t('reminders.needsTitle')} />}
          {unreadable && title && !isReadable(title) && <FieldError text={t('common.unreadable')} />}
          <SectionLabel>{t('reminders.remindMe')}</SectionLabel>
          <Animated.View style={title && !draft.rule ? missing.shakeStyle : undefined}>
          <PickGrid
            across={2}
            invalid={missing.missed && !draft.rule}
            accessibilityLabel={t('reminders.remindMe')}
            cells={[
              ...quick.map(({ id, at }) => ({ key: id, label: t(`reminders.${id}`), detail: at.date === now?.date ? labels.time(at.time) : labels.reminder(at), on: picked === id })),
              { key: 'other', label: t('reminders.custom'), detail: picked === 'other' && draft.rule ? describe(draft.rule) : t('reminders.customHint'), on: picked === 'other' },
            ]}
            onPick={(key) => {
              const at = quick.find((q) => q.id === key)?.at;
              if (at) update({ rule: once(at.date, at.time) });
              else openPage('when');
            }}
          />
          </Animated.View>
          {missing.missed && !draft.rule && <FieldError gap="above" text={t('reminders.needsTime')} />}
          {/* Notes behind a link (M168): most reminders have none; a tap turns it into the box, typed in place. */}
          {notesOpen || draft.notes ? (
            <TextInput
              value={draft.notes}
              onChangeText={(notes) => update({ notes })}
              placeholder={t('quickAdd.fields.notes')}
              placeholderTextColor={colors.ink3}
              selectionColor={colors.accent}
              accessibilityLabel={t('quickAdd.fields.notes')}
              autoFocus={notesOpen}
              multiline
              maxLength={taskLimits.notesMax}
              textAlignVertical="top"
              style={[styles.notes, { marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface2, fontFamily: type.body.fontFamily, fontSize: type.body.fontSize, color: colors.ink }]}
            />
          ) : (
            <Pressable onPress={() => setNotesOpen(true)} accessibilityRole="button" hitSlop={8} style={[styles.addNotes, { gap: space.xs, marginTop: space.md }]}>
              <Feather name="plus" size={18} color={colors.accent} />
              <Text variant="bodyMedium" color="accent">{t('reminders.addNotes')}</Text>
            </Pressable>
          )}
          {task && <View style={[styles.divider, { backgroundColor: colors.line, marginTop: space.md }]} />}
          {task && <ListRow label={t('reminders.makeTask')} icon={<Feather name="check-circle" size={20} color={colors.accent} />} onPress={makeTask} />}
          {task && <ListRow label={t('reminders.delete')} icon={<Feather name="trash-2" size={20} color={colors.danger} />} onPress={() => void del()} divider={false} />}
        </ScrollView>
      )}

      {page === 'when' && now && <RemindMePage start={draft.rule ?? once(addDays(now.date, 1), '09:00')} now={now} onSet={(rule) => pick({ rule })} />}

    </Sheet>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  // Font and size only on inputs: a lineHeight on an iOS TextInput clips descenders.
  title: { flex: 1, paddingTop: 8, paddingBottom: 12, paddingHorizontal: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  clear: { marginVertical: 0 },
  divider: { height: StyleSheet.hairlineWidth },
  notes: { minHeight: 72, maxHeight: 160 },
  addNotes: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 4 },
});
