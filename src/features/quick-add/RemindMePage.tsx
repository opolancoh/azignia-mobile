import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { EVERY_DAY, firstRing, type Often, type ReminderRule } from '@/core/dates/reminderRule';
import { formatLocalTime } from '@/core/dates/localDate';
import type { LocalDate, LocalTime } from '@/core/types';
import { useDateGridLabels } from '@/shared/hooks/useDateGridLabels';
import { useDateLabels } from '@/shared/hooks/useDateLabels';
import { useReminderText, WEEK_ORDER } from '@/shared/hooks/useReminderText';
import { Capsules, DateGrid, DockedAction, ListRow, PickGrid, SectionLabel, Text, TimeWheel, useTheme, warnHaptic } from '@/shared/ui';

const OFTEN: Often[] = ['once', 'daily', 'monthly', 'yearly'];

/**
 * Remind me (M163): how often first, then only what that needs, the time, and a line with the rule and its first ring.
 * Set saves only when it would ring.
 */
export function RemindMePage({ start, now, onSet }: { start: ReminderRule; now: { date: LocalDate; time: LocalTime }; onSet(rule: ReminderRule): void }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  const locale = i18n.language;
  const labels = useDateLabels(now.date);
  const { describe, dayName } = useReminderText(now.date);
  const gridLabels = useDateGridLabels();
  const [rule, setRule] = useState(start);
  const [timeOpen, setTimeOpen] = useState(false);
  const [tried, setTried] = useState(false);
  const edit = (changes: Partial<ReminderRule>) => setRule((r) => ({ ...r, ...changes }));

  const first = firstRing(rule, now);
  const problem = first ? null : rule.often === 'daily' && !rule.days.length ? t('reminders.rule.noDays') : t('reminders.rule.past');
  // Said once, in Set's second line (M112); the page says only why it can't ring.
  const summary = first ? (rule.often === 'once' ? describe(rule) : t('reminders.rule.first', { rule: describe(rule), date: labels.day(first) })) : undefined;
  const set = () => {
    if (!first) {
      setTried(true);
      warnHaptic();
      return;
    }
    onSet({ ...rule, date: first });
  };

  const toggleDay = (d: number) => edit({ days: rule.days.includes(d) ? rule.days.filter((x) => x !== d) : [...rule.days, d] });
    const dayCells = (count: number) => Array.from({ length: count }, (_, i) => ({ key: String(i + 1), label: String(i + 1), on: rule.day === i + 1 }));

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.lg, paddingBottom: space.lg }}>
        <Capsules
          layout="grow"
          accessibilityLabel={t('reminders.remindMe')}
          options={OFTEN.map((o) => ({ value: o, label: t(`reminders.often.${o}`) }))}
          value={rule.often}
          onPick={(often) => edit({ often })}
        />

        {rule.often === 'once' && (
          <DateGrid
            value={rule.date}
            min={now.date}
            locale={locale}
            onPick={(date) => edit({ date })}
            labels={gridLabels}
          />
        )}

        {rule.often === 'daily' && (
          <View>
            <SectionLabel
              flush
              action={{ label: t(rule.days.length ? 'reminders.rule.clearDays' : 'reminders.rule.everyDay'), onPress: () => edit({ days: rule.days.length ? [] : EVERY_DAY }) }}
            >
              {t('reminders.rule.days')}
            </SectionLabel>
            <PickGrid
              look="round"
              multiple
              across={7}
              cells={WEEK_ORDER.map((d) => ({ key: String(d), label: dayName(d, 'narrow'), on: rule.days.includes(d), accessibilityLabel: dayName(d, 'long') }))}
              onPick={(d) => toggleDay(Number(d))}
            />
          </View>
        )}

        {rule.often === 'monthly' && (
          <View style={{ gap: space.sm }}>
            <Text variant="footnote" color="ink2">{t('reminders.rule.onDay')}</Text>
            <PickGrid across={7} cells={dayCells(31)} onPick={(d) => edit({ day: Number(d) })} />
            {rule.day >= 29 && <Text variant="footnote" color="ink2">{t('reminders.rule.shortMonths')}</Text>}
          </View>
        )}

        {rule.often === 'yearly' && (
          <DateGrid
            yearless
            value={`2028-${String(rule.month).padStart(2, '0')}-${String(rule.day).padStart(2, '0')}`}
            min={now.date}
            locale={locale}
            labels={gridLabels}
            onPick={(date) => edit({ month: Number(date.slice(5, 7)), day: Number(date.slice(8)) })}
          />
        )}

        <View>
          <ListRow
            label={t('reminders.time')}
            icon={<Feather name="clock" size={20} color={colors.ink3} />}
            value={<Text variant="body" color="accent">{formatLocalTime(rule.time, locale)}</Text>}
            onPress={() => setTimeOpen(!timeOpen)}
            divider={false}
          />
          {timeOpen && (
            <TimeWheel value={rule.time} onChange={(time) => edit({ time })} locale={locale} labels={{ hour: t('wheels.hour'), minute: t('wheels.minute'), period: t('wheels.period') }} />
          )}
        </View>

        {!first && <Text variant="footnote" color={tried ? 'danger' : 'ink3'} accessibilityLiveRegion="polite">{problem}</Text>}
      </ScrollView>
      <DockedAction label={t('reminders.set')} detail={summary} onPress={set} />
    </>
  );
}

