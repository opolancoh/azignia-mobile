import { useTranslation } from 'react-i18next';

import { addDays, formatLocalDate } from '@/core/dates/localDate';

import { WEEK_ORDER } from './useReminderText';

/** A Sunday: day names come from Intl (in the app's language) for SUNDAY + n. */
const SUNDAY = '2026-10-04';

/** What a DateGrid says: Today, ‹ ›, and the weekdays' initials, Monday first, in the app's language. */
export function useDateGridLabels() {
  const { t, i18n } = useTranslation();
  return {
    today: t('dates.today'),
    previous: t('dates.previous'),
    next: t('dates.next'),
    weekdays: WEEK_ORDER.map((d) => formatLocalDate(addDays(SUNDAY, d), i18n.language, { weekday: 'narrow' })),
  };
}
