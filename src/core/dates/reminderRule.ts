import type { LocalDate, LocalTime } from '../types';

import { dayOfMonth, monthEnd } from './calendar';
import { addDays, weekday } from './localDate';

/** How often a reminder rings (M163); Daily is on its days, so it covers weekly too (M165). */
export type Often = 'once' | 'daily' | 'monthly' | 'yearly';

/**
 * A reminder's whole rule as Remind me sets it (M163): `date` for once; `days` (0 Sunday … 6 Saturday) for daily;
 * `day` (1–31) for monthly and yearly, `month` (1–12) for yearly; `time` always.
 */
export interface ReminderRule {
  often: Often;
  date: LocalDate;
  time: LocalTime;
  days: number[];
  day: number;
  month: number;
}

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKEND = [6, 0];

/** The repeat the API keeps for a rule (D110): every day is Daily, Monday to Friday Weekdays, other days Weekly on them. */
export type RuleRepeat =
  | { pattern: 'daily' | 'weekdays' }
  | { pattern: 'weekly'; days: number[] }
  | { pattern: 'monthly' | 'yearly'; day: number };

const sameDays = (a: number[], b: number[]) => a.length === b.length && b.every((d) => a.includes(d));

export function repeatOf(rule: ReminderRule): RuleRepeat | null {
  if (rule.often === 'once') return null;
  if (rule.often === 'daily' && rule.days.length === 7) return { pattern: 'daily' };
  if (rule.often === 'daily') return sameDays(rule.days, WEEKDAYS) ? { pattern: 'weekdays' } : { pattern: 'weekly', days: [...rule.days].sort() };
  return { pattern: rule.often, day: rule.day };
}

/** Its day in `date`'s month: the 31st is the month's last day in a shorter one, as the API counts. */
const dayIn = (date: LocalDate, day: number) => Math.min(day, dayOfMonth(monthEnd(date)));

const rings = (rule: ReminderRule, date: LocalDate) =>
  rule.often === 'daily' ? rule.days.includes(weekday(date))
  : rule.often === 'monthly' ? dayOfMonth(date) === dayIn(date, rule.day)
  : rule.often === 'yearly' ? Number(date.slice(5, 7)) === rule.month && dayOfMonth(date) === dayIn(date, rule.day)
  : date === rule.date;

/** The first day it rings at its time after `now`, which the API keeps as the reminder's date; null when it never would. */
export function firstRing(rule: ReminderRule, now: { date: LocalDate; time: LocalTime }): LocalDate | null {
  if (rule.often === 'daily' && !rule.days.length) return null;
  if (rule.often === 'once') return rule.date > now.date || (rule.date === now.date && rule.time > now.time) ? rule.date : null;
  for (let i = 0; i <= 366; i++) {
    const date = addDays(now.date, i);
    if ((i > 0 || rule.time > now.time) && rings(rule, date)) return date;
  }
  return null;
}

/** The API's day names, 0 Sunday. */
export const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
type DayName = (typeof DAY_NAMES)[number];

/** A reminder's repeat as the API takes and returns it (D110). */
export interface RuleRepeatBody {
  pattern: 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
  daysOfWeek?: DayName[];
  dayOfMonth?: number;
}

/** What the API keeps for a rule: its repeat, counted from the reminder's date; null for once. */
export function repeatBodyOf(rule: ReminderRule): RuleRepeatBody | null {
  const r = repeatOf(rule);
  if (!r) return null;
  if (r.pattern === 'weekly') return { pattern: 'weekly', daysOfWeek: r.days.map((d) => DAY_NAMES[d]!) };
  if (r.pattern === 'monthly' || r.pattern === 'yearly') return { pattern: r.pattern, dayOfMonth: r.day };
  return { pattern: r.pattern };
}

/** A rule from a reminder's date and time and the repeat it has, to edit it. */
export function ruleOf(at: { date: LocalDate; time: LocalTime }, repeat: { pattern: RuleRepeatBody['pattern']; daysOfWeek?: DayName[] | null; dayOfMonth?: number | null } | null | undefined): ReminderRule {
  const base: ReminderRule = { often: 'once', date: at.date, time: at.time, days: EVERY_DAY, day: dayOfMonth(at.date), month: Number(at.date.slice(5, 7)) };
  if (!repeat) return base;
  if (repeat.pattern === 'daily') return { ...base, often: 'daily' };
  if (repeat.pattern === 'weekdays') return { ...base, often: 'daily', days: WEEKDAYS };
  if (repeat.pattern === 'weekly') return { ...base, often: 'daily', days: repeat.daysOfWeek?.length ? repeat.daysOfWeek.map((d) => DAY_NAMES.indexOf(d)) : [weekday(at.date)] };
  return { ...base, often: repeat.pattern, day: repeat.dayOfMonth ?? base.day };
}
