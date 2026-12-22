import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { appInfo } from '@/shared/appInfo';

/** Our own iOS module (modules/reminder-actions): only in our builds, not in Expo Go. */
const keeper = requireOptionalNativeModule<{ finish(identifier: string): void }>('ReminderActions');

/** Whether a reminder's Done and snoozes run without opening the app (M180); in Expo Go they open it. */
export const actsInBackground = Platform.OS === 'ios' ? !!keeper : Platform.OS === 'android' && !appInfo.expoGo;

/** The action was saved or its failure shown: iOS may suspend the app, and the reminder doesn't ring again by itself. */
export const finishAction = (identifier: string) => keeper?.finish(identifier);
