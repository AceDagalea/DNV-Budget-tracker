import { Tabs, useLocalSearchParams } from 'expo-router';

import { MonthEditor } from '../../components/MonthEditor';
import { monthLabel } from '../../lib/budget';

export default function PastMonth() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const valid = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month);
  if (!valid) return null;
  return (
    <>
      <Tabs.Screen options={{ title: monthLabel(month) }} />
      <MonthEditor month={month} />
    </>
  );
}
