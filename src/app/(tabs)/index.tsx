import { MonthEditor } from '../../components/MonthEditor';
import { useBudget } from '../../state/BudgetContext';

export default function BudgetTab() {
  const { currentMonth } = useBudget();
  return (
    <MonthEditor
      month={currentMonth}
      sections={['income', 'fixed']}
      hint="Tap any line to edit or delete it. Income and fixed expenses carry over to next month."
    />
  );
}
