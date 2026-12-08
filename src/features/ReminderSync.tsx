import { useEffect } from 'react';

import { getLanguage } from '../i18n';
import { DEFAULT_REMINDERS, planReminders, syncReminders } from '../lib/notify';
import { useBudget } from '../state/BudgetContext';

/** Keeps the scheduled deadline reminders in step with the settings. Renders nothing. */
export function ReminderSync() {
  const { prefs, tax, ready } = useBudget();
  const cfg = prefs.reminders ?? DEFAULT_REMINDERS;
  const iva = (tax.ivaRegime ?? 'general') === 'general';
  const irpf = tax.seventyPercentRule !== 'yes' && tax.method !== 'modulos';
  const key = `${cfg.on}|${cfg.daysBefore.join(',')}|${cfg.hour}|${iva}|${irpf}|${getLanguage()}`;
  useEffect(() => {
    if (!ready) return;
    syncReminders(cfg.on ? planReminders(new Date(), cfg, { iva, irpf }) : []).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);
  return null;
}
