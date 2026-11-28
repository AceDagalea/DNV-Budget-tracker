import { MonthEditor } from '../components/MonthEditor';
import { useBudget } from '../state/BudgetContext';

export default function ThisMonth() {
  const { currentMonth } = useBudget();
  return <MonthEditor month={currentMonth} />;
}
