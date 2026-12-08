import { Pressable, View } from 'react-native';

import { LineItem, deductibleAmount } from '../lib/budget';
import { guessCategory } from '../lib/categories';
import { formatEuro } from '../lib/money';
import { CategoryIcon, Chip, T } from '../ui/kit';
import { personColor, useTheme } from '../ui/theme';
import { tr } from '../i18n';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Today", "Yesterday", or "Wed 25". */
export function shortDate(iso: string, today = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((t.getTime() - date.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${DAYS[date.getDay()]} ${d}`;
}

/** One line in a list: category icon, name, who paid, business share, amount. */
export function ItemRow({
  item,
  people,
  first,
  onPress,
  sub,
  showPayer = true,
}: {
  item: LineItem;
  people: string[];
  first?: boolean;
  onPress?: () => void;
  sub?: string;
  showPayer?: boolean;
}) {
  const { c } = useTheme();
  const idx = item.paidFrom ? people.indexOf(item.paidFrom) : -1;
  const payer = idx >= 0 ? personColor(c, idx) : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 64,
        paddingVertical: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.divider,
      }}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${item.name}, ${formatEuro(item.amount)}${onPress ? ', edit' : ''}`}
    >
      <CategoryIcon id={item.category ?? guessCategory(item.name)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bold" numberOfLines={2}>
          {item.name}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 3 }}>
          {showPayer && people.length > 0 && (
            <Chip
              label={payer ? item.paidFrom! : tr('Shared')}
              color={payer ? payer.text : c.muted}
              bg={payer ? payer.soft : c.divider}
            />
          )}
          {item.deductiblePercent ? (
            <Chip label={tr('{p}% business · {x}', { p: item.deductiblePercent, x: formatEuro(deductibleAmount(item)) })} color={c.save} bg={c.saveSoft} />
          ) : null}
          {sub ? <Chip label={tr(sub)} /> : null}
        </View>
      </View>
      <T v="amount">{formatEuro(item.amount)}</T>
    </Pressable>
  );
}
