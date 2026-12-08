import { Redirect, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddSheet } from '../../features/AddSheet';
import { useBudget } from '../../state/BudgetContext';
import { Icon } from '../../ui/Icon';
import { T } from '../../ui/kit';
import { fonts, useTheme } from '../../ui/theme';
import { tr } from '../../i18n';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: string }> = {
  index: { label: 'Home', icon: 'tabHome' },
  budget: { label: 'Budget', icon: 'tabBudget' },
  tax: { label: 'Tax', icon: 'tabTax' },
  settings: { label: 'Settings', icon: 'tabSettings' },
};

/** Floating dark tab bar with the + button in the middle. */
function FloatingTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const openSheet = useAddSheet();
  return (
    <View
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: Math.max(insets.bottom, 12),
        height: 66,
        borderRadius: 24,
        backgroundColor: c.bar,
        flexDirection: 'row',
        alignItems: 'center',
        shadowColor: c.shadow,
        shadowOpacity: 0.35,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
        elevation: 10,
      }}
    >
      {state.routes.map((route, index) => {
        if (route.name === 'add')
          return (
            <View key={route.key} style={{ flex: 1, alignItems: 'center' }}>
              <Pressable
                onPress={() => openSheet()}
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 17,
                  backgroundColor: c.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: c.accent,
                  shadowOpacity: 0.45,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 6 },
                  elevation: 6,
                }}
                accessibilityRole="button"
                accessibilityLabel={tr('Add')}
              >
                <Icon name="plus" color="#fff" size={26} strokeWidth={2.6} />
              </Pressable>
            </View>
          );
        const meta = TABS[route.name];
        if (!meta) return null;
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            onPress={() => !focused && navigateToTab(route.key)}
            style={{ flex: 1, alignItems: 'center', gap: 3 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tr(meta.label)}
          >
            <Icon name={meta.icon} color={focused ? c.accent : c.onBarMuted} size={23} />
            <T style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: focused ? c.onBar : c.onBarMuted }}>{tr(meta.label)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const { prefs } = useBudget();
  const { c } = useTheme();
  if (!prefs.onboarded) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.page } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="add" />
      <Tabs.Screen name="tax" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
