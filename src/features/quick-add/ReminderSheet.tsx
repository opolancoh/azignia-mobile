import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { addDays, formatShortTime, nowIn } from '@/core/dates/localDate';
import { firstRing, repeatBodyOf, ruleOf, type ReminderRule } from '@/core/dates/reminderRule';
import { quickReminders } from '@/core/dates/reminders';
import type { LocalDate, LocalTime } from '@/core/types';
import { isReadable } from '@/core/validation/rules';
import { newTaskId, useCreateTask, useDeleteTask, useReminderActions } from '@/data/tasks/mutations';
import { useTask } from '@/data/tasks/queries';
import { taskLimits, type Task } from '@/data/tasks/types';
import { useMe } from '@/data/tenancy/queries';
import { ReminderIcon } from '@/shared/components';
import { useReminderText } from '@/shared/hooks/useReminderText';
import { useReminderSheet } from '@/shared/quickAdd/reminderSheetStore';
import { Capsules, ClearButton, confirm, ListRow, SectionLabel, Sheet, SkeletonRow, Text, useTheme, useToast, warnHaptic, type SheetProps } from '@/shared/ui';

import { NotesPage } from './NotesPage';
import { RemindMePage } from './RemindMePage';

type Page = 'form' | 'when' | 'notes';

interface Draft {
  title: string;
  notes: string;
  rule: ReminderRule | null;
}

const once = (date: LocalDate, time: LocalTime): ReminderRule => ruleOf({ date, time }, null);

/**
 * The Reminder sheet (06-mobile.md, M114, M163, D110): "remind me to X at Y". A title, Remind me as one choice in
 * capsules (In 1 hour, 6 PM or 9 PM, Tomorrow 9 AM, then Other…, which opens the Remind me page and then shows the
 * rule) and Notes; nothing else. From the +'s Reminder it adds one, shown at once (M100); from a reminder's row it edits it, with Make it a
 * task and Delete.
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
  if (task.data) return <ReminderForm task={task.data} />;
  return (
    <Sheet visible={open} size="fit" onDismiss={hide} dismissLabel={t('quickAdd.close')} title={t('reminders.edit')} left={{ label: t('quickAdd.cancel'), onPress: hide }}>
      <View>{[70, 55].map((w) => <SkeletonRow key={w} width={w} />)}</View>
    </Sheet>
  );
}

function ReminderForm({ task }: { task?: Task }) {
  const { t, i18n } = useTranslation();
  const { colors, space, type } = useTheme();
  const open = useReminderSheet((s) => s.open);
  const hide = useReminderSheet((s) => s.hide);
  const me = useMe().data;
  const create = useCreateTask();
  const actions = useReminderActions();
  const remove = useDeleteTask();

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
  const [beforePage, setBeforePage] = useState<Draft>(draft);
  const update = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));
  const { describe } = useReminderText(now?.date);

  const title = draft.title.trim();
  const [noTime, setNoTime] = useState(false);
  const [unreadable, setUnreadable] = useState(false);   // shown until the title has a letter, number or emoji (M124)

  function submit() {
    if (!title) return;
    if (!isReadable(title)) {
      setUnreadable(true);
      warnHaptic();
      return;
    }
    const rule = draft.rule;
    if (!rule) {
      setNoTime(true);
      warnHaptic();
      return;
    }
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
  const titles: Record<Exclude<Page, 'form'>, string> = { when: t('reminders.remindMe'), notes: t('quickAdd.fields.notes') };
  const quick = now ? quickReminders(now, true) : [];
  const picked = draft.rule && (quick.find(({ at }) => draft.rule!.often === 'once' && at.date === draft.rule!.date && at.time === draft.rule!.time)?.id ?? 'other');
  const header: Pick<SheetProps, 'title' | 'left' | 'right'> =
    page === 'form'
      ? { title: t(task ? 'reminders.edit' : 'reminders.new'), left: { label: t('quickAdd.cancel'), onPress: hide }, right: { label: t(task ? 'common.save' : 'quickAdd.submit'), emphasis: true, disabled: !title, onPress: submit } }
      : { title: titles[page], left: { icon: 'chevron-left', label: t('reminders.reminder'), onPress: () => setPage('form') } };

  return (
    <Sheet visible={open} size={page === 'form' ? 'fit' : 'large'} onDismiss={page === 'form' ? hide : () => setPage('form')} onBackdropPress={page === 'form' ? hide : () => { setDraft(beforePage); setPage('form'); }} dismissLabel={t('quickAdd.close')} {...header}>
      {page === 'form' && (
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={styles.shrink}>
          <View style={styles.titleRow}>
            <TextInput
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
          </View>
          {unreadable && !isReadable(title) && <Text variant="footnote" color="danger" accessibilityLiveRegion="polite" style={{ marginBottom: space.sm }}>{t('common.unreadable')}</Text>}
          <SectionLabel>{t('reminders.remindMe')}</SectionLabel>
          {now && (
            <Capsules
              accessibilityLabel={t('reminders.remindMe')}
              value={picked}
              onPick={(id) => {
                const at = quick.find((q) => q.id === id)?.at;
                if (at) update({ rule: once(at.date, at.time) });
                else openPage('when');
              }}
              options={[
                ...quick.map(({ id, at }) => {
                  const time = formatShortTime(at.time, i18n.language);
                  return { value: id as string, label: id === 'inAnHour' ? t('reminders.inAnHour') : id === 'tomorrow' ? `${t('reminders.tomorrow')} ${time}` : time };
                }),
                {
                  value: 'other',
                  label: picked === 'other' && draft.rule ? describe(draft.rule) : t('reminders.other'),
                  icon: (color: string) => <ReminderIcon color={color} size={15} />,
                },
              ]}
            />
          )}
          {noTime && !draft.rule && (
            <Text variant="footnote" color="danger" accessibilityLiveRegion="polite" style={{ marginTop: space.sm }}>{t('reminders.needsTime')}</Text>
          )}
          <View style={[styles.divider, { backgroundColor: colors.line, marginTop: space.md }]} />
          <ListRow
            label={t('quickAdd.fields.notes')}
            icon={<Feather name="align-left" size={20} color={draft.notes.trim() ? colors.accent : colors.ink3} />}
            value={<Text variant="bodyMedium" color={draft.notes.trim() ? 'ink' : 'ink3'} numberOfLines={1}>{draft.notes.trim() || t('reminders.none')}</Text>}
            onPress={() => openPage('notes')}
            onClear={draft.notes.trim() ? () => update({ notes: '' }) : undefined}
            clearLabel={t('quickAdd.clearNotes')}
            divider={!!task}
          />
          {task && <ListRow label={t('reminders.makeTask')} icon={<Feather name="check-circle" size={20} color={colors.accent} />} onPress={makeTask} />}
          {task && <ListRow label={t('reminders.delete')} icon={<Feather name="trash-2" size={20} color={colors.danger} />} onPress={() => void del()} divider={false} />}
        </ScrollView>
      )}

      {page === 'when' && now && <RemindMePage start={draft.rule ?? once(addDays(now.date, 1), '09:00')} now={now} onSet={(rule) => pick({ rule })} />}

      {page === 'notes' && <NotesPage value={draft.notes} onChange={(notes) => update({ notes })} />}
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
});
