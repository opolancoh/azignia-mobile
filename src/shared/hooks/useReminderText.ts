import { useTranslation } from 'react-i18next';

import { addDays, formatLocalDate } from '@/core/dates/localDate';
import { repeatOf, WEEKEND, type ReminderRule } from '@/core/dates/reminderRule';
import type { LocalDate } from '@/core/types';

import { useDateLabels } from './useDateLabels';

/** A Sunday: day names come from Intl (in the app's language) for SUNDAY + n. */
const SUNDAY: LocalDate = '2026-10-04';
/** Monday first, as the calendar (M72). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** A reminder's rule in words (M163): "Every month on the 15th, 3:00 PM", "Weekdays, 8:00 AM", "Tue, Nov 10, 9:00 AM". */
export function useReminderText(today: LocalDate | undefined) {
  const { t, i18n } = useTranslation();
  const labels = useDateLabels(today);
  const locale = i18n.language;
  const dayName = (day: number, width: 'short' | 'narrow' | 'long') => formatLocalDate(addDays(SUNDAY, day), locale, { weekday: width });

  const describe = (rule: ReminderRule) => {
    const time = labels.time(rule.time);
    const repeat = repeatOf(rule);
    if (!repeat) return t('reminders.rule.once', { date: labels.day(rule.date), time });
    if (repeat.pattern === 'daily' || repeat.pattern === 'weekdays') return t(`reminders.rule.${repeat.pattern}`, { time });
    if (repeat.pattern === 'weekly')
      return repeat.days.length === 2 && WEEKEND.every((d) => repeat.days.includes(d))
        ? t('reminders.rule.weekends', { time })
        : t('reminders.rule.days', { days: WEEK_ORDER.filter((d) => repeat.days.includes(d)).map((d) => dayName(d, 'short')).join(', '), time });
    if (repeat.pattern === 'monthly') return t('reminders.rule.monthly', { count: rule.day, ordinal: true, time });
    return t('reminders.rule.yearly', { date: formatLocalDate(`2028-${String(rule.month).padStart(2, '0')}-${String(rule.day).padStart(2, '0')}`, locale, { month: 'short', day: 'numeric' }), time });
  };

  /** What Set saves: the rule and, for a repeat, its first ring ("· first tomorrow", "· first Sun, Nov 15"). */
  const summary = (rule: ReminderRule, first: LocalDate) => {
    if (rule.often === 'once') return describe(rule);
    const near = first === today || (!!today && first === addDays(today, 1));
    const day = labels.day(first);
    return t('reminders.rule.first', { rule: describe(rule), date: near ? day.toLocaleLowerCase(locale) : day });
  };

  return { describe, summary, dayName };
}
