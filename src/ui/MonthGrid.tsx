import { ReactNode, useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { monthLabel, monthShort } from '../lib/budget';
import { Icon } from './Icon';
import { CloseButton, Pill, SHEET_BACKDROP, T } from './kit';
import { TAP_MIN, cardShadow, fonts, useTheme } from './theme';
import { tr } from '../i18n';

/** A small note shown under a month in the grid, e.g. what was saved. */
export type MonthMark = { text: string; color?: string };

const pad = (n: number) => String(n).padStart(2, '0');
const yearOf = (key: string) => Number(key.split('-')[0]);

/**
 * A whole year at a glance: year arrows on top, then the 12 months in a 3×4 grid.
 * Tap a month to pick it. Months after `maxMonth` can't be picked.
 */
export function YearMonthGrid({
  selected,
  onPick,
  currentMonth,
  maxMonth,
  marks,
}: {
  selected: string;
  onPick: (m: string) => void;
  /** Today's month: outlined, and the "This month" shortcut goes here. */
  currentMonth: string;
  /** Last month that can be picked. Defaults to `currentMonth`. */
  maxMonth?: string;
  /** Notes to show under months, by "YYYY-MM" key. */
  marks?: Record<string, MonthMark | undefined>;
}) {
  const { c } = useTheme();
  const last = maxMonth ?? currentMonth;
  const [year, setYear] = useState(yearOf(selected));
  useEffect(() => setYear(yearOf(selected)), [selected]);
  const canNext = year < yearOf(last);

  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const rows = [months.slice(0, 3), months.slice(3, 6), months.slice(6, 9), months.slice(9, 12)];

  return (
    <View style={{ gap: 10 }}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.card, borderRadius: 16 }, cardShadow(c)]}>
        <Pressable
          onPress={() => setYear(year - 1)}
          hitSlop={6}
          style={{ width: TAP_MIN, height: TAP_MIN, alignItems: 'center', justifyContent: 'center' }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${year - 1}`}
        >
          <Icon name="chevronLeft" color={c.ink} size={18} />
        </Pressable>
        <T style={{ flex: 1, textAlign: 'center', fontFamily: fonts.display, fontSize: 20, letterSpacing: -0.4 }} accessibilityRole="header">
          {year}
        </T>
        <Pressable
          onPress={() => canNext && setYear(year + 1)}
          disabled={!canNext}
          hitSlop={6}
          style={{ width: TAP_MIN, height: TAP_MIN, alignItems: 'center', justifyContent: 'center', opacity: canNext ? 1 : 0.3 }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${year + 1}`}
        >
          <Icon name="chevronRight" color={c.ink} size={18} />
        </Pressable>
      </View>

      <View style={{ gap: 8 }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map((m) => {
              const on = m === selected;
              const now = m === currentMonth;
              const locked = m > last;
              const mark = marks?.[m];
              return (
                <Pressable
                  key={m}
                  onPress={() => onPick(m)}
                  disabled={locked}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      minHeight: 58,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 8,
                      gap: 2,
                      backgroundColor: on ? c.selectedBg : c.card,
                      borderWidth: 2,
                      borderColor: on ? c.selected : c.line,
                      opacity: locked ? 0.4 : pressed ? 0.7 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: locked }}
                  accessibilityLabel={`${monthLabel(m)}${now ? ', this month' : ''}${mark ? `, ${mark.text}` : ''}`}
                >
                  <T v="bold" color={locked ? c.muted : c.ink} style={{ fontFamily: on ? fonts.bodyBold : fonts.bodySemi }}>
                    {monthShort(m)}
                  </T>
                  {mark ? (
                    <T style={{ fontFamily: fonts.bodyBold, fontSize: 14, fontVariant: ['tabular-nums'] }} color={mark.color ?? c.muted}>
                      {mark.text}
                    </T>
                  ) : now ? (
                    <T style={{ fontFamily: fonts.bodyBold, fontSize: 14 }} color={c.accent}>
                      {tr('Now')}
                    </T>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {yearOf(selected) !== year || selected !== currentMonth ? (
        <View style={{ alignItems: 'center' }}>
          <Pill label={tr('Back to this month')} onPress={() => onPick(currentMonth)} />
        </View>
      ) : null}
    </View>
  );
}

/** A bottom sheet holding a `YearMonthGrid`. Picking a month closes it. */
export function MonthSheet({
  visible,
  title = 'Pick a month',
  onClose,
  footer,
  ...grid
}: Parameters<typeof YearMonthGrid>[0] & {
  visible: boolean;
  title?: string;
  onClose: () => void;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: SHEET_BACKDROP }} onPress={onClose} accessibilityLabel={tr('Close')} />
      <View
        style={{
          backgroundColor: c.page,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingTop: 10,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 16,
          gap: 12,
        }}
      >
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.line }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="title" style={{ fontSize: 28, lineHeight: 34 }}>
            {tr(title)}
          </T>
          <CloseButton onPress={onClose} />
        </View>
        <YearMonthGrid {...grid} />
        {footer}
      </View>
    </Modal>
  );
}

/** The button that shows the chosen month and opens the year picker. */
export function MonthButton({ month, onPress, compact }: { month: string; onPress: () => void; compact?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: c.card,
          borderRadius: compact ? 99 : 14,
          minHeight: TAP_MIN,
          paddingVertical: compact ? 8 : 12,
          paddingHorizontal: 14,
        },
        cardShadow(c),
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${monthLabel(month)}, change month`}
    >
      <Icon name="calendar" color={c.icon} size={compact ? 16 : 18} />
      <T v="bold" style={{ flex: compact ? undefined : 1 }}>
        {monthLabel(month)}
      </T>
      <Icon name="chevronDown" color={c.muted} size={compact ? 14 : 16} />
    </Pressable>
  );
}
