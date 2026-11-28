import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '../components/theme';
import { BudgetProvider } from '../state/BudgetContext';

export default function RootLayout() {
  return (
    <BudgetProvider>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'This month',
            tabBarLabel: 'Budget',
            tabBarIcon: ({ focused, size }) => <Ionicons name="wallet-outline" color={focused ? colors.primary : colors.muted} size={size} />,
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: 'History',
            tabBarIcon: ({ focused, size }) => <Ionicons name="time-outline" color={focused ? colors.primary : colors.muted} size={size} />,
          }}
        />
        <Tabs.Screen name="month/[month]" options={{ href: null, title: 'Month' }} />
      </Tabs>
    </BudgetProvider>
  );
}
