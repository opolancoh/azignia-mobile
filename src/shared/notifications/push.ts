import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { isConnectionError } from '@/core/http/problem';
import { collaborationApi } from '@/data/collaboration/api';
import { appInfo } from '@/shared/appInfo';
import i18n from '@/shared/i18n/i18n';
import { perfCount } from '@/shared/perf/counters';

const INSTALL_KEY = 'azignia.installId';

/** The channel pushes arrive on (Android): the API sends none, so they land on "default". */
const CHANNEL = 'default';

/**
 * Push needs a real phone and our own build (TestFlight, the Android release build): Expo Go can't receive it on
 * Android since SDK 53, so it isn't tried there at all (docs/push-setup.md). Activity works the same either way.
 */
export const pushSupported = !appInfo.expoGo && Device.isDevice;

/** The Expo push token this phone registered, for Me › About in test builds (copied into Expo's push tool). */
export const usePushToken = create<{ token: string | null; set(token: string | null): void }>()((set) => ({
  token: null,
  set: (token) => set({ token }),
}));

let installId: string | null = null;

/** Made once per install and kept: the API's device row (PUT /me/devices/{installId}). */
export async function getInstallId(): Promise<string> {
  installId ??= await SecureStore.getItemAsync(INSTALL_KEY);
  if (!installId) {
    installId = randomUUID();
    await SecureStore.setItemAsync(INSTALL_KEY, installId);
  }
  return installId;
}

let registered: string | null = null;
/** The phone's own token (APNs, FCM) last handled, and whether we are asking for it now. */
let device: unknown = null;
let asking = false;

/**
 * Sends this phone's push token to the API (D97), when push works here and notifications are allowed. Again only when
 * the token changes (`changed`, from the token listener), or `force` (a new sign-in). Failures wait for the next launch
 * or return to the app.
 */
export async function registerPush(force = false, changed?: Notifications.DevicePushToken): Promise<void> {
  if (!pushSupported) return;
  // Asking the phone for its token fires the token listener again (expo-notifications): without this it never stops.
  if (changed && (asking || changed.data === device)) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: i18n.t('push.channel'), importance: AndroidImportance.HIGH });
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!changed) asking = true;
  const devicePushToken = changed ?? (await Notifications.getDevicePushTokenAsync().finally(() => (asking = false)));
  const same = devicePushToken.data === device;
  device = devicePushToken.data;
  if (same && registered && !force) return;
  perfCount('tokens');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken });
  if (!force && token === registered) return;
  await collaborationApi.registerDevice(await getInstallId(), Platform.OS === 'ios' ? 'ios' : 'android', token);
  registered = token;
  usePushToken.getState().set(token);
}

/**
 * Before signing out: no more pushes for this user here. False when Azignia couldn't be reached: the sign-out keeps it
 * pending and tries again (M88). Signed out locally either way (an ended session stops them too).
 */
export async function unregisterPush(): Promise<boolean> {
  registered = null;
  device = null;
  usePushToken.getState().set(null);
  if (!pushSupported) return true;
  await Notifications.setBadgeCountAsync(0).catch(() => undefined);
  return collaborationApi.removeDevice(await getInstallId()).then(() => true, (e: unknown) => !isConnectionError(e));
}
