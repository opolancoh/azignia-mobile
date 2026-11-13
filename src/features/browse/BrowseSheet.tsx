import { Feather } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { limits } from '@/core/validation/limits';
import { isReadable } from '@/core/validation/rules';
import { newTagName, stripInvalidTagChars, TAG_NAME_MAX } from '@/core/validation/tags';
import { tasksApi } from '@/data/tasks/api';
import { useCreateTaskList, useCreateTeam, useRenameTag, useRenameTeam, useSaveTag, useUpdateTaskList } from '@/data/tasks/mutations';
import { useTaskLists, useTags, useTeams } from '@/data/tasks/queries';
import type { SortMode } from '@/data/tasks/types';
import { taskLimits } from '@/data/tasks/types';
import { errorMessage } from '@/shared/i18n/errors';
import { listColors, confirm, ListRow, Notice, SectionLabel, Sheet, Text, TextField, useMissing, useTheme, useToast, warnHaptic } from '@/shared/ui';

import { SORT_MODES } from './browseSections';
import { useBrowseSheet, type BrowseSheetTarget } from '@/shared/browseSheet/browseSheetStore';

/**
 * Browse's sheets (M38, large size, M28): New list (name, color, sort; private, or in the team it was opened from, M97) and Edit list (name and color; sort is in the list's menu, M64), New team
 * and Rename team, Edit tag (name, the user's own color). A draft saved with Create or Save; Cancel with changes asks
 * first (M26). Mounted once in App; `useBrowseSheet` says what it edits.
 */
export function BrowseSheet() {
  const session = useBrowseSheet((s) => s.session);
  const target = useBrowseSheet((s) => s.target);
  return target ? <Editor key={session} target={target} /> : null;   // each opening starts from the saved values
}

function Editor({ target }: { target: BrowseSheetTarget }) {
  const { t } = useTranslation();
  const open = useBrowseSheet((s) => s.open);
  const hide = useBrowseSheet((s) => s.hide);
  const onCreated = useBrowseSheet((s) => s.onCreated);
  const taskLists = useTaskLists().data ?? [];
  const teams = useTeams().data ?? [];
  const tags = useTags().data ?? [];

  const list = target.kind === 'list' && target.id ? taskLists.find((c) => c.id === target.id) : undefined;
  const team = target.kind === 'team' && target.id ? teams.find((x) => x.id === target.id) : undefined;
  const tag = target.kind === 'tag' ? tags.find((x) => x.name === target.name) : undefined;
  const [initial] = useState(() => ({
    name: list?.name ?? team?.name ?? tag?.name ?? '',
    color: list?.color ?? tag?.color ?? null,   // a new list starts with no color (D124)
    sort: list?.sortMode ?? ('manual' as SortMode),
  }));
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState<string | null>(initial.color);
  const [sort, setSort] = useState<SortMode>(initial.sort);
  const teamId = target.kind === 'list' && !target.id ? target.teamId : undefined;
  const newIn = teamId ? teams.find((x) => x.id === teamId) : undefined;

  const createList = useCreateTaskList();
  const updateList = useUpdateTaskList();
  const createTeam = useCreateTeam();
  const renameTeam = useRenameTeam();
  const saveTag = useSaveTag();
  const renameTag = useRenameTag();
  const busy = createList.isPending || updateList.isPending || createTeam.isPending || renameTeam.isPending || saveTag.isPending || renameTag.isPending;
  const error = createList.error ?? updateList.error ?? createTeam.error ?? renameTeam.error ?? saveTag.error ?? renameTag.error;

  const isNew = target.kind === 'list' ? !target.id : target.kind === 'team' ? !target.id : false;
  const inbox = !!list?.isInbox;
  const trimmed = name.trim();
  const [unreadable, setUnreadable] = useState(false);   // shown until the name has a letter, number or emoji (M124)
  const tagName = target.kind === 'tag' ? newTagName(name) : undefined;
  const dirty = name !== initial.name || color !== initial.color || sort !== initial.sort;
  const valid = target.kind === 'tag' ? !!tagName : inbox || trimmed.length > 0;
  const missing = useMissing();
  const nameInput = useRef<TextInputInstance>(null);

  const title = target.kind === 'tag' ? t('browse.sheet.tag')
    : target.kind === 'team' ? t(isNew ? 'browse.newTeam' : 'browse.sheet.team')
    : inbox ? t('browse.inbox') : t(isNew ? 'browse.newList' : 'browse.sheet.list');

  const done = (message?: string) => {
    hide();
    if (message) useToast.getState().show({ message });
  };

  const save = async () => {
    if (busy) return;
    if (!valid) {
      missing.flag();
      nameInput.current?.focus();
      return;
    }
    if (target.kind !== 'tag' && !inbox && !isReadable(trimmed)) {
      setUnreadable(true);
      warnHaptic();
      return;
    }
    if (target.kind === 'list') {
      if (list) {
        updateList.mutate(
          { taskList: list, body: { ...(inbox || trimmed === list.name ? {} : { name: trimmed }), ...(inbox || color === list.color ? {} : { color }), ...(sort === list.sortMode ? {} : { sortMode: sort }) } },
          { onSuccess: () => done(t('browse.saved')) },
        );
      } else {
        createList.mutate({ name: trimmed, color, teamId, sortMode: sort }, {
          onSuccess: (created) => { done(t('browse.created', { name: trimmed })); onCreated?.(created.id); },
        });
      }
    } else if (target.kind === 'team') {
      if (team) renameTeam.mutate({ team, name: trimmed }, { onSuccess: () => done(t('browse.saved')) });
      else createTeam.mutate(trimmed, { onSuccess: (created) => { done(t('browse.teamCreated', { name: trimmed })); onCreated?.(created.id); } });
    } else {
      const from = target.name, to = tagName!;
      if (to !== from) {
        // Rename or merge (a name in use): ask first when other people's tasks change too (product: Tag rules 6).
        const merge = tags.some((x) => x.name === to);
        const preview = await (merge ? tasksApi.mergeTag(from, to, true) : tasksApi.renameTag(from, to, true)).catch(() => undefined);
        const shared = preview?.sharedTasks ?? 0;
        if (merge || shared) {
          const ok = await confirm({
            title: t(merge ? 'browse.mergeTitle' : 'browse.renameTitle', { from, to }),
            message: [merge && t('browse.mergeBody', { from, to }), shared > 0 && t('browse.alsoShared', { count: shared })].filter(Boolean).join(' '),
            confirmLabel: t(merge ? 'browse.merge' : 'browse.rename'),
            cancelLabel: t('common.cancel'),
            destructive: false,
          });
          if (!ok) return;
        }
        renameTag.mutate({ name: from, to, merge }, {
          onSuccess: () => (color !== initial.color ? saveTag.mutate({ name: to, color }, { onSuccess: () => done(t('browse.saved')) }) : done(t('browse.saved'))),
        });
      } else saveTag.mutate({ name: from, color }, { onSuccess: () => done(t('browse.saved')) });
    }
  };

  const cancel = async () => {
    if (dirty) {
      const ok = await confirm({ title: t('browse.discardTitle'), message: t('browse.discardBody'), confirmLabel: t('browse.discard'), cancelLabel: t('browse.keepEditing') });
      if (!ok) return;
    }
    hide();
  };

  return (
    <Sheet
      visible={open}
      onDismiss={cancel}
      dismissLabel={t('common.close')}
      title={title}
      left={{ label: t('common.cancel'), onPress: cancel }}
      right={{ label: t(isNew ? 'browse.create' : 'common.save'), onPress: save, emphasis: true, disabled: !isNew && !dirty, busy }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {error && <View style={styles.gap}><Notice>{errorMessage(error)}</Notice></View>}
        {!inbox && (
          <Animated.View style={missing.shakeStyle}>
          <TextField
            ref={nameInput}
            label={t('browse.sheet.name')}
            value={name}
            onChangeText={(v) => setName(target.kind === 'tag' ? stripInvalidTagChars(v.replace(/\s/g, '-')).toLowerCase() : v)}
            placeholder={t(target.kind === 'tag' ? 'browse.sheet.tagPlaceholder' : target.kind === 'team' ? 'browse.sheet.teamPlaceholder' : 'browse.sheet.listPlaceholder')}
            maxLength={target.kind === 'tag' ? TAG_NAME_MAX : target.kind === 'team' ? limits.teamNameMax : taskLimits.taskListNameMax}
            autoCapitalize={target.kind === 'tag' ? 'none' : 'sentences'}
            autoCorrect={target.kind !== 'tag'}
            hint={target.kind === 'tag' ? t('browse.sheet.tagHint') : target.kind === 'team' ? t('browse.sheet.teamHint') : undefined}
            error={missing.missed && !valid ? t('browse.sheet.needsName') : unreadable && !isReadable(trimmed) ? t('common.unreadable') : undefined}
          />
          </Animated.View>
        )}
        {target.kind !== 'team' && !inbox && <Swatches value={color} onChange={setColor} />}
        {list && !inbox && list.sharing !== 'private' && <Text variant="footnote" color="ink3" style={styles.gap}>{t('browse.sheet.sameForAll')}</Text>}
        {newIn && <Text variant="footnote" color="ink3" style={styles.gap}>{t('browse.sheet.teamListHint', { name: newIn.name })}</Text>}
        {target.kind === 'list' && isNew && (
          <>
            <SectionLabel>{t('browse.sheet.sortBy')}</SectionLabel>
            {SORT_MODES.map((s, i) => <ListRow key={s} label={t(`browse.sort.${s}`)} selected={sort === s} onPress={() => setSort(s)} divider={i < SORT_MODES.length - 1} />)}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

/**
 * The color swatches (user data, listColors) after No color: lists and tags may have none (D124). A color set
 * elsewhere (an import, another app) that isn't a swatch still shows, picked, as one more.
 */
function Swatches({ value, onChange }: { value: string | null; onChange(color: string | null): void }) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const known = value ? listColors.find((c) => c.toLowerCase() === value.toLowerCase()) : undefined;
  const picked = known ?? value;
  const options: (string | null)[] = [null, ...listColors, ...(value && !known ? [value] : [])];
  return (
    <>
      <SectionLabel>{t('browse.sheet.color')}</SectionLabel>
      <View style={[styles.swatches, { gap: space.xs }]} accessibilityRole="radiogroup">
        {options.map((c) => {
          const on = c === picked;
          return (
            <Pressable key={c ?? 'none'} onPress={() => onChange(c)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={c ?? t('browse.sheet.noColor')} style={styles.swatch}>
              <View style={[styles.ring, { borderColor: on ? (c ?? colors.tagDefault) : 'transparent' }]}>
                <View style={[styles.dot, { backgroundColor: c ?? colors.tagDefault }]}>{!c && <Feather name="slash" size={16} color={colors.surface} />}</View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  gap: { marginVertical: 8 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  swatch: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
