import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert, Platform, Pressable, StyleSheet, Text } from 'react-native';

import { MonthEditor } from '../../components/MonthEditor';
import { colors } from '../../components/theme';
import { monthLabel } from '../../lib/budget';
import { useBudget } from '../../state/BudgetContext';

export default function PastMonth() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const { deleteMonth, currentMonth } = useBudget();
  const valid = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month);
  if (!valid) return null;

  const confirmDelete = () => {
    const remove = () => {
      deleteMonth(month);
      router.back();
    };
    const message = `This removes all income and expenses saved for ${monthLabel(month)}.`;
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(message)) remove();
      return;
    }
    Alert.alert(`Delete ${monthLabel(month)}?`, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: monthLabel(month),
          headerRight:
            month === currentMonth
              ? undefined
              : () => (
                  <Pressable onPress={confirmDelete} style={styles.headerButton} accessibilityRole="button">
                    <Text style={styles.headerButtonText}>Delete month</Text>
                  </Pressable>
                ),
        }}
      />
      <MonthEditor month={month} />
    </>
  );
}

const styles = StyleSheet.create({
  headerButton: { paddingHorizontal: 16, paddingVertical: 6 },
  headerButtonText: { color: colors.negative, fontSize: 15, fontWeight: '500' },
});
