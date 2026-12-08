/**
 * Tax deadline reminders as local notifications. Nothing leaves the phone: the notifications are
 * scheduled on the device from the filing calendar (./tax/deadlines).
 */
import { Platform } from 'react-native';

import { longDate, tr } from '../i18n';
import { Deadline, reminderDays, upcomingDeadlines } from './tax/deadlines';

export const DEFAULT_REMINDERS = { on: false, daysBefore: [10, 2], hour: 10 };

type Notifications = typeof import('expo-notifications');
function load(): Notifications | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as Notifications;
  } catch {
    return null;
  }
}

export async function askPermission(): Promise<boolean> {
  const N = load();
  if (!N) return false;
  const cur = await N.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await N.requestPermissionsAsync();
  return req.granted;
}

const ID_PREFIX = 'deadline-';

export type PlannedReminder = { id: string; when: Date; title: string; body: string };

/** The reminders to schedule for the coming deadlines. */
export function planReminders(today: Date, cfg: { daysBefore: number[]; hour: number }, forms: { iva: boolean; irpf: boolean }): PlannedReminder[] {
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = iso(today);
  const out: PlannedReminder[] = [];
  for (const d of upcomingDeadlines(todayIso, 4, { ivaForms: forms.iva, irpfForm: forms.irpf })) {
    if (!d.forms.length) continue;
    for (const day of reminderDays(d, cfg.daysBefore, todayIso)) {
      const [y, m, dd] = day.split('-').map(Number);
      const when = new Date(y, m - 1, dd, cfg.hour, 0, 0);
      if (when <= today) continue;
      out.push({ id: `${ID_PREFIX}${d.year}-${d.quarter}-${day}`, when, ...text(d) });
    }
  }
  return out;
}

function text(d: Deadline) {
  const forms = d.forms.map((f) => `Modelo ${f}`).join(', ');
  return {
    title: tr('Q{q} tax forms due {date}', { q: d.quarter, date: longDate(d.closes) }),
    body: tr('{forms}. Paying by direct debit? Set it up by {dd}.', { forms, dd: longDate(d.directDebitBy) }),
  };
}

/** Replace the scheduled deadline reminders with the current plan (or none when off). */
export async function syncReminders(plan: PlannedReminder[]): Promise<void> {
  const N = load();
  if (!N) return;
  const existing = await N.getAllScheduledNotificationsAsync();
  await Promise.all(existing.filter((n) => n.identifier.startsWith(ID_PREFIX)).map((n) => N.cancelScheduledNotificationAsync(n.identifier)));
  for (const r of plan)
    await N.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.when },
    });
}
