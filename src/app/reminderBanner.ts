import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';

import type { LocalDate } from '@/core/types';
import { toastError } from '@/shared/i18n/errors';
import { actsInBackground, finishAction } from '@/shared/notifications/backgroundActions';
import { runReminderAction } from '@/shared/notifications/reminderActions';
import { isReminderAction, ringAgain } from '@/shared/notifications/reminders';

import { queryClient } from './queryClient';
import './services';   // the HTTP client: Android runs an action with no App mounted

const TASK = 'azignia.reminderAction';
const SAVED_KEY = 'azignia.reminderActionsSaved';
const KEEP = 20;

const running = new Map<string, Promise<void>>();

/**
 * A reminder notification's Done or snooze (M114, M180), with the app open, in the background or just started for it, so it
 * uses nothing from React. Not saved: the reminder rings again saying so (a toast with the app open).
 */
function handle(response: Notifications.NotificationResponse): Promise<void> {
  const { identifier, content } = response.notification.request;
  const { taskId, date, at } = content.data ?? {};
  const action = response.actionIdentifier;
  if (!isReminderAction(action) || typeof taskId !== 'string') return Promise.resolve();
  // The same action can arrive twice (Android's task and the listener, or again when the app opens).
  const key = [taskId, date, at, action].join('|');
  const run = running.get(key) ?? (async () => {
    try {
      const saved = await savedKeys();
      if (saved.includes(key)) return;
      await runReminderAction(action, taskId, queryClient, typeof date === 'string' ? (date as LocalDate) : undefined);
      await AsyncStorage.setItem(SAVED_KEY, JSON.stringify([key, ...saved].slice(0, KEEP))).catch(() => undefined);
      await Notifications.dismissNotificationAsync(identifier).catch(() => undefined);   // Android leaves it after an action
    } catch (e) {
      if (!actsInBackground || AppState.currentState === 'active') toastError(e);
      else await ringAgain(identifier, content).catch(() => undefined);
    } finally {
      finishAction(identifier);
      running.delete(key);
    }
  })();
  running.set(key, run);
  return run;
}

async function savedKeys(): Promise<string[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SAVED_KEY)) ?? '[]') as string[];
  } catch {
    return [];
  }
}

if (Platform.OS !== 'web') {
  Notifications.addNotificationResponseReceivedListener((response) => void handle(response));
  // The action that started the app arrived before this listener. A tap is PushWatcher's: it stays.
  const last = Notifications.getLastNotificationResponse();
  if (last && isReminderAction(last.actionIdentifier)) {
    Notifications.clearLastNotificationResponse();
    void handle(last);
  }
}

// Android starts only this task when the app is closed; it must be defined as the bundle loads.
if (Platform.OS === 'android' && actsInBackground) {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
    if (data && 'actionIdentifier' in data) await handle(withData(data));
  });
  void TaskManager.isTaskRegisteredAsync(TASK)
    .then((registered) => (registered ? undefined : Notifications.registerTaskAsync(TASK)))
    .catch(() => undefined);
}

/** The task gets the notification's data as `dataString`; only listeners get it read into `data`. */
function withData(response: Notifications.NotificationResponse): Notifications.NotificationResponse {
  const { notification } = response;
  const content = notification.request.content as Notifications.NotificationContent & { dataString?: string };
  if (typeof content.dataString !== 'string') return response;
  const data = JSON.parse(content.dataString) as Record<string, unknown>;
  return { ...response, notification: { ...notification, request: { ...notification.request, content: { ...content, data } } } };
}
