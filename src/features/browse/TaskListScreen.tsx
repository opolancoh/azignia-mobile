import { Feather } from '@expo/vector-icons';
import { useNavigation, type StaticScreenProps } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { todayIn } from '@/core/dates/localDate';
import type { Id } from '@/core/types';
import { useCompleteTask, useReopenTask } from '@/data/tasks/mutations';
import { useTaskLists, useMembers, useTasks, useTaskPages, useTeams } from '@/data/tasks/queries';
import type { TaskSummary } from '@/data/tasks/types';
import { useMe } from '@/data/tenancy/queries';
import { BarTitle, TaskRow, useBarTitle } from '@/shared/components';
import { errorMessage } from '@/shared/i18n/errors';
import { SelectionAll, SelectionBar, SelectionCancel, SelectionTitle } from '@/shared/selection/SelectionBar';
import { selectable, useSelectionScope } from '@/shared/selection/selectionStore';
import { useSessionStore } from '@/shared/session/sessionStore';
import { ColorDot, HeaderButton, listColor, Notice, Screen, Skeleton, SkeletonIcons, SkeletonRow, Text, useTheme, useToast } from '@/shared/ui';
import { useQuickAdd } from '@/shared/quickAdd/quickAddStore';
import { usePullRefresh } from '@/shared/hooks/usePullRefresh';

import { useBrowseMenus } from './browseMenus';
import { CompletedRow } from '@/shared/components/CompletedRow';
import { useFoldedLists } from '@/shared/hooks/foldedListsStore';
import { useListKind } from '@/shared/hooks/useListKind';
import { useRowBleed } from '@/shared/components/TaskRow';

type Item =
  | { type: 'header'; key: string }
  | { type: 'task'; key: string; task: TaskSummary }
  | { type: 'empty'; key: string }
  | { type: 'heldHead'; key: string }
  | { type: 'held'; key: string; task: TaskSummary }
  | { type: 'doneHead'; key: string }
  | { type: 'done'; key: string; task: TaskSummary }
  | { type: 'skeleton'; key: string; width: number };

/**
 * A list (M38), pushed from Browse or a team: its open tasks in its own sort mode. Add a task, docked at the bottom, empty
 * list or full, opens Quick add on this list (M103). The top (M64): the title,
 * then one line, "3 open · Shared" (or Private; a team's list just "3 open", M148; M130, M160): People and Share are in •••,
 * which opens the list's menu as a sheet. After the open tasks,
 * when the list has some (`completedTasks`), a **Completed** section that folds (M63): open by default, the fold kept per
 * list on the device, its tasks fetched only while open, newest first, paged (D54). Tasks on hold (D91, M80) wait in their own section between the open tasks and
 * Completed, open by default and folding from its heading, loaded only when the list has some (`onHoldTasks`).
 * Selecting (M81): a long press on a task or ••• › Select tasks; the top bar becomes Cancel · "3 selected" · All, the
 * selection bar takes Add a task's place, and Completed folds away meanwhile. Scrolled, the bar shows the name over
 * "3 open" (M94).
 */
export function TaskListScreen({ route }: StaticScreenProps<{ taskListId: Id; backTitle?: string }>) {
  const { taskListId, backTitle } = route.params;
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const bleed = useRowBleed();
  const navigation = useNavigation();
  const me = useMe().data;
  const today = me ? todayIn(me.timeZone) : undefined;
  const taskLists = useTaskLists();
  const taskList = taskLists.data?.find((c) => c.id === taskListId);
  const tasks = useTasks({ taskListId, sort: 'taskList' });
  const userId = useSessionStore((s) => s.userId);
  const folded = useFoldedLists((s) => (userId ? !!s.byUser[userId]?.[taskListId] : false));
  const doneCount = taskList?.completedTasks ?? 0;
  const showDone = doneCount > 0 && !folded;
  const heldCount = taskList?.onHoldTasks ?? 0;
  const [heldFolded, setHeldFolded] = useState(false);
  const held = useTasks({ taskListId, status: 'onHold' }, heldCount > 0);
  const done = useTaskPages({ taskListId, status: 'completed', limit: 20 }, showDone);   // nothing fetched while folded
  const shared = !!taskList && taskList.sharing !== 'private';
  const members = useMembers({ kind: 'taskList', id: taskListId }, shared);
  const listKind = useListKind();
  const refreshControl = usePullRefresh(tasks, held, done, members, taskLists);
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const toggleDone = () => userId && useFoldedLists.getState().setFolded(userId, taskListId, !folded);
  // Completing hides the task while Completed is folded, so it offers Undo (M56); open, the task shows up there.
  const completeTask = (task: TaskSummary) =>
    complete.mutate(task, {
      onSuccess: () => folded && useToast.getState().show({ message: t('browse.completedToast', { title: task.title }), action: { label: t('common.undo'), onPress: () => reopen.mutate(task) } }),
    });
  const { listMenu } = useBrowseMenus();
  const teams = useTeams().data;
  const team = taskList?.team ? teams?.find((x) => x.id === taskList.team!.id) : undefined;
  const list = useRef<FlashListRef<Item>>(null);
  const { selecting, start } = useSelectionScope();
  // Manual puts a new task on top (D85): after adding, the list scrolls up to show it (M60).
  const added = () => {
    if (taskList?.sortMode === 'manual') list.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const bar = useBarTitle();
  const name = taskList ? (taskList.isInbox ? t('browse.inbox') : taskList.name) : '';
  const pickable = [...(tasks.data?.items ?? []), ...(held.data?.items ?? [])].filter(selectable);
  useLayoutEffect(() => {
    if (selecting) {
      navigation.setOptions({ headerBackVisible: false, gestureEnabled: false, headerLeft: () => <SelectionCancel />, headerTitle: () => <SelectionTitle />, headerRight: () => <SelectionAll tasks={pickable} /> });
      return;
    }
    navigation.setOptions({
      headerBackVisible: true,
      headerBackTitle: backTitle,   // from a team: the team screen has no title of its own
      gestureEnabled: true,
      headerLeft: undefined,
      headerTitle: () => <BarTitle shown={bar.shown} title={name} line={tasks.data ? t('browse.openShort', { count: tasks.data.total ?? tasks.data.items.length }) : undefined} />,
      // + adds at once, opening Quick add on this list (M162); ••• waits for the tasks (M115): Select and the sort act on them.
      headerRight: () => (
        <View style={styles.headerRight}>
          <HeaderButton icon="plus" label={t('browse.addTaskTo', { name })} onPress={() => useQuickAdd.getState().show({ taskListId, onAdded: added })} />
          {!taskList || tasks.isPending ? <SkeletonIcons count={1} /> : (
              <Pressable onPress={() => listMenu(taskList, () => navigation.goBack(), pickable.length ? () => start() : undefined)} accessibilityRole="button" accessibilityLabel={t('browse.menu.title')} style={styles.more}>
                <Feather name="more-horizontal" size={22} color={colors.accent} />
              </Pressable>
          )}
        </View>
      ),
    });
  });

  const open = (task: TaskSummary) => navigation.navigate('TaskDetail', { taskId: task.id });
  const items: Item[] = [{ type: 'header', key: 'header' }];
  const rows = tasks.data?.items ?? [];
  if (tasks.isPending) [70, 55, 62].forEach((width) => items.push({ type: 'skeleton', key: `k${width}`, width }));
  else if (rows.length) rows.forEach((task) => items.push({ type: 'task', key: task.id, task }));
  else items.push({ type: 'empty', key: 'empty' });
  if (!tasks.isPending && heldCount > 0) {
    items.push({ type: 'heldHead', key: 'heldHead' });
    if (!heldFolded) (held.data?.items ?? []).forEach((task) => items.push({ type: 'held', key: `h-${task.id}`, task }));
  }
  if (!tasks.isPending && doneCount > 0 && !selecting) {
    items.push({ type: 'doneHead', key: 'doneHead' });
    if (showDone && done.isPending) [62, 48].forEach((width) => items.push({ type: 'skeleton', key: `dk${width}`, width }));
    else if (showDone) (done.data?.pages.flatMap((p) => p.items) ?? []).forEach((task) => items.push({ type: 'done', key: `d-${task.id}`, task }));
  }
  const doneTotal = done.data?.pages[0]?.total ?? doneCount;
  const openTotal = tasks.data?.total ?? rows.length;
  const people = members.data ?? [];
  // People with tasks here who aren't in it (D70).
  const outsideOf = (r: TaskSummary) => !!r.assignee && r.assignee.id !== me?.id && !people.some((m) => m.userId === r.assignee?.id);
  // A team the user is in says the rest on its own page, People included (M148).
  const kind = taskList && !team && listKind(taskList);

  const renderItem = ({ item }: { item: Item }) => {
    switch (item.type) {
      case 'header':
        return (
          <View style={{ paddingBottom: space.md, gap: space.xxs }}>
            <View style={[styles.title, { gap: space.sm }]}>
              {taskList?.isInbox ? <Feather name="inbox" size={22} color={colors.accent} /> : <ColorDot color={taskList ? listColor(taskList.color) : undefined} size={14} />}
              <Text variant="title" accessibilityRole="header" numberOfLines={2} style={styles.fill}>{taskList ? (taskList.isInbox ? t('browse.inbox') : taskList.name) : ''}</Text>
            </View>
            {(!taskList || tasks.isPending) && <Skeleton width={140} height={12} style={{ marginTop: space.xs }} />}
            {taskList && !tasks.isPending && (
              <View style={[styles.line, { gap: space.xs }]}>
                <Text variant="subhead" color="ink3">{openTotal ? t('browse.openShort', { count: openTotal }) : t('browse.noTasksYet')}</Text>
                {kind && (
                  <>
                    <Text variant="subhead" color="ink3">·</Text>
                    <Feather name={shared ? 'users' : 'lock'} size={14} color={colors.ink2} />
                    <Text variant="subhead" color="ink2" numberOfLines={1} style={styles.shrink}>{kind}</Text>
                  </>
                )}
              </View>
            )}
            {tasks.error && (
              <View style={{ marginTop: space.md }}>
                <Notice>{errorMessage(tasks.error)}</Notice>
              </View>
            )}
          </View>
        );
      case 'task':
        return <TaskRow task={item.task} today={today} showDue showList={false} outside={shared && !!members.data && outsideOf(item.task)} selectable onComplete={completeTask} onPress={open} />;
      case 'empty':
        return (
          <View style={[styles.empty, { gap: space.xs, paddingVertical: space.huge }]}>
            <Feather name="check-circle" size={28} color={colors.accent} />
            <Text variant="bodyMedium">{t((taskList?.completedTasks ?? 0) > 0 ? 'browse.listAllDone' : 'browse.listEmpty')}</Text>
            <Text variant="footnote" color="ink3">{t('browse.listEmptyBody')}</Text>
          </View>
        );
      case 'heldHead':
        return (
          <Pressable onPress={() => setHeldFolded((f) => !f)} accessibilityRole="button" accessibilityState={{ expanded: !heldFolded }} style={[styles.doneHead, { gap: space.xs, marginTop: space.lg }]}>
            <Feather name="chevron-right" size={16} color={colors.ink2} style={!heldFolded && styles.turned} />
            <Text variant="label" color="ink2">{t('hold.section')}</Text>
            <Text variant="label" color="ink3">{held.data?.total ?? heldCount}</Text>
          </Pressable>
        );
      case 'held':
        return <TaskRow task={item.task} today={today} showDue showList={false} selectable onComplete={completeTask} onPress={open} />;
      case 'doneHead':
        return (
          <Pressable
            onPress={toggleDone}
            accessibilityRole="button"
            accessibilityState={{ expanded: !folded }}
            style={[styles.doneHead, { gap: space.xs, marginTop: space.lg }]}
          >
            <Feather name="chevron-right" size={16} color={colors.ink2} style={!folded && styles.turned} />
            <Text variant="label" color="ink2">{t('browse.completed')}</Text>
            <Text variant="label" color="ink3">{doneTotal}</Text>
          </Pressable>
        );
      case 'done':
        return <CompletedRow task={item.task} showList={false} onPress={() => open(item.task)} />;
      case 'skeleton':
        return <SkeletonRow width={item.width} />;
    }
  };

  return (
    <Screen edges={['bottom']} contentStyle={styles.fill}>
      <FlashList
        style={bleed.style}
        refreshControl={refreshControl}
        ref={list}
        data={items}
        renderItem={renderItem}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        onEndReached={() => showDone && done.hasNextPage && !done.isFetchingNextPage && done.fetchNextPage()}
        onEndReachedThreshold={0.5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ ...bleed.contentContainerStyle, paddingBottom: space.lg }}
      />
      {selecting && <SelectionBar />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  title: { flexDirection: 'row', alignItems: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  empty: { alignItems: 'center' },
  doneHead: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44 },
  turned: { transform: [{ rotate: '90deg' }] },
});
