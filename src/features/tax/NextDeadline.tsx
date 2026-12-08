import { View } from 'react-native';

import { longDate, tr } from '../../i18n';
import { daysBetween, upcomingDeadlines } from '../../lib/tax/deadlines';
import { useBudget } from '../../state/BudgetContext';
import { Icon } from '../../ui/Icon';
import { Card, T } from '../../ui/kit';
import { taxText, useTheme } from '../../ui/theme';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The next filing window: which forms, how many days left, and the direct-debit cut-off. */
export function NextDeadline({ compact }: { compact?: boolean }) {
  const { c } = useTheme();
  const { tax } = useBudget();
  const today = iso(new Date());
  const iva = (tax.ivaRegime ?? 'general') === 'general';
  const irpf = tax.seventyPercentRule !== 'yes' && tax.method !== 'modulos';
  const next = upcomingDeadlines(today, 1, { ivaForms: iva, irpfForm: irpf })[0];
  if (!next || !next.forms.length) return null;
  const days = daysBetween(today, next.closes);
  const open = today >= next.opens;
  const urgent = open && days <= 7;
  return (
    <Card style={[{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 16 }, urgent && { borderColor: c.danger, borderWidth: 2 }]}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: urgent ? c.danger + '1A' : c.taxSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="calendar" color={urgent ? c.danger : taxText(c)} size={22} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="bold">
          {open
            ? tr('Q{q} filing is open: {days} days left', { q: next.quarter, days })
            : tr('Next filing: Q{q}, opens {date}', { q: next.quarter, date: longDate(next.opens) })}
        </T>
        <T v="sub">
          {next.forms.map((f) => `Modelo ${f}`).join(' · ')} · {tr('last day {date}', { date: longDate(next.closes) })}
          {!compact && open ? ` · ${tr('direct debit by {date}', { date: longDate(next.directDebitBy) })}` : ''}
        </T>
      </View>
    </Card>
  );
}
