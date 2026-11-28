import { MonthEditor } from '../../components/MonthEditor';
import { useBudget } from '../../state/BudgetContext';

export default function SpendingTab() {
  const { currentMonth } = useBudget();
  return (
    <MonthEditor
      month={currentMonth}
      sections={['oneOff']}
      hint="One-off spending counts for this month only and doesn't carry over."
    />
  );
}
