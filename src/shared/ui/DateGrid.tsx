import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addMonths, dayOfMonth, monthEnd, monthOf, monthStart } from '@/core/dates/calendar';
import { addDays, formatLocalDate, weekday } from '@/core/dates/localDate';
import type { LocalDate } from '@/core/types';

import { PickGrid } from './PickGrid';
import { Text } from './Text';
import { useTheme } from './theme';

export interface DateGridProps {
  value: LocalDate | null;
  onPick(date: LocalDate): void;
  /** Today: accent, where Today goes back; days before it can't be picked unless `past` (a due date can be late). */
  min: LocalDate;
  past?: boolean;
  /** A date every year (a reminder's Yearly, M163): no year, today or weekdays (they change yearly); `value` in 2028, so Feb 29 is there. */
  yearless?: boolean;
  locale: string;
  labels: { today: string; previous: string; next: string; weekdays: string[] };
}

/** Yearless dates sit in a leap year, so Feb 29 is there. */
const LEAP = '2028';

/**
 * A month to pick a day in, Monday first, ‹ › by month. Its title opens the year's twelve months (‹ › by year), so a
 * date years ahead is a few taps (M163); Today goes back.
 */
export function DateGrid({ value, onPick, min, past = false, yearless = false, locale, labels }: DateGridProps) {
  const { colors, space } = useTheme();
  const [month, setMonth] = useState(monthStart(value ?? min));
  const [months, setMonths] = useState(false);
  const year = Number(month.slice(0, 4));
  const away = !yearless && monthOf(month) !== monthOf(min);
  const step = (n: number) => {
    const next = addMonths(month, months ? n * 12 : n);
    setMonth(yearless ? `${LEAP}${next.slice(4)}` : next);
  };
  const title = yearless ? formatLocalDate(month, locale, { month: 'long' }) : months ? String(year) : formatLocalDate(month, locale, { month: 'long', year: 'numeric' });
  const open = past || yearless;

  const blanks = yearless ? 0 : (weekday(month) + 6) % 7;
  const days = Array.from({ length: dayOfMonth(monthEnd(month)) }, (_, i) => addDays(month, i));
  const monthCells = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    return { key: m, label: formatLocalDate(m, locale, { month: 'short' }), on: monthOf(m) === monthOf(month), disabled: !open && monthOf(m) < monthOf(min) };
  });

  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.head, { gap: space.xs }]}>
        <Pressable onPress={() => setMonths(!months)} accessibilityRole="button" accessibilityState={{ expanded: months }} hitSlop={8} style={[styles.title, { gap: space.xxs }]}>
          <Text variant="headline" color="heading">{title}</Text>
          <Feather name={months ? 'chevron-down' : 'chevron-right'} size={18} color={colors.accent} />
        </Pressable>
        {away && (
          <Pressable onPress={() => { setMonth(monthStart(min)); setMonths(false); }} accessibilityRole="button" hitSlop={8} style={{ paddingHorizontal: space.sm }}>
            <Text variant="subhead" color="accent">{labels.today}</Text>
          </Pressable>
        )}
        {!(yearless && months) && (
          <>
            <Pressable onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={labels.previous} hitSlop={6} style={styles.arrow}>
              <Feather name="chevron-left" size={22} color={colors.accent} />
            </Pressable>
            <Pressable onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={labels.next} hitSlop={6} style={styles.arrow}>
              <Feather name="chevron-right" size={22} color={colors.accent} />
            </Pressable>
          </>
        )}
      </View>
      {months ? (
        <PickGrid across={4} cells={monthCells} onPick={(m) => { setMonth(m); setMonths(false); }} />
      ) : (
        <>
          {!yearless && <View style={styles.weekdays}>
            {labels.weekdays.map((d, i) => <Text key={i} variant="caption" color="ink3" style={[styles.weekday, { fontWeight: '700' }]}>{d}</Text>)}
          </View>}
          <PickGrid
            look="plain"
            across={7}
            cells={[
              ...Array.from({ length: blanks }, () => null),
              ...days.map((d) => ({ key: d, label: String(dayOfMonth(d)), on: d === value, disabled: !open && d < min, marked: !yearless && d === min, accessibilityLabel: formatLocalDate(d, locale, yearless ? { month: 'long', day: 'numeric' } : { weekday: 'long', month: 'long', day: 'numeric' }) })),
            ]}
            onPick={onPick}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { flexDirection: 'row', alignItems: 'center', marginRight: 'auto' },
  arrow: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  weekdays: { flexDirection: 'row', paddingBottom: 4 },
  weekday: { flex: 1, textAlign: 'center' },
});
