import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';

import { colors } from '../../components/theme';

export default function TabsLayout() {
  return (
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
          title: 'Monthly budget',
          tabBarLabel: 'Budget',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="wallet-outline" color={focused ? colors.primary : colors.muted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="spending"
        options={{
          title: 'One-off spending',
          tabBarLabel: 'Spending',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="card-outline" color={focused ? colors.primary : colors.muted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="tax"
        options={{
          title: 'Quarterly tax',
          tabBarLabel: 'Tax',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="calculator-outline" color={focused ? colors.primary : colors.muted} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History & savings',
          tabBarLabel: 'History',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="time-outline" color={focused ? colors.primary : colors.muted} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
