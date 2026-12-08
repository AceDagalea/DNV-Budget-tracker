import { Redirect, Tabs, router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddSheet } from '../../features/AddSheet';
import { useBudget } from '../../state/BudgetContext';
import { useSync } from '../../state/SyncContext';
import { Icon, LogoMark } from '../../ui/Icon';
import { T } from '../../ui/kit';
import { SIDEBAR_WIDTH, useWide } from '../../ui/layout';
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

/** Sidebar for wide screens (the web app on a computer). Same tabs, plus a big Add button and the sync state. */
function SideBar({ state, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const openSheet = useAddSheet();
  const sync = useSync();
  const syncText = {
    unconfigured: tr('Only on this device'),
    signedOut: tr('Sign in to sync'),
    noHousehold: tr('Finish sync setup'),
    locked: tr('Unlock to sync'),
    ready: tr(sync.error ? 'Not synced' : sync.syncing ? 'Syncing…' : 'Synced'),
  }[sync.status.kind];
  const syncOk = sync.status.kind === 'ready' && !sync.error;
  return (
    <View style={{ width: SIDEBAR_WIDTH, backgroundColor: c.bar, paddingVertical: 24, paddingHorizontal: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, marginBottom: 18 }}>
        <LogoMark size={34} bg={c.pine} sun={c.tax} />
        <T style={{ fontFamily: fonts.display, fontSize: 20, color: c.onBar, letterSpacing: -0.4 }}>Autónomo+</T>
      </View>
      <Pressable
        onPress={() => openSheet()}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: c.accent,
          borderRadius: 14,
          paddingVertical: 12,
          paddingHorizontal: 14,
          marginBottom: 14,
          opacity: pressed ? 0.85 : 1,
        })}
        accessibilityRole="button"
        accessibilityLabel="Add"
      >
        <Icon name="plus" color="#fff" size={20} strokeWidth={2.6} />
        <T style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: '#fff' }}>{tr('Add')}</T>
      </Pressable>
      {state.routes.map((route, index) => {
        const meta = TABS[route.name];
        if (!meta) return null;
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            onPress={() => !focused && navigateToTab(route.key)}
            style={(st) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 11,
              paddingHorizontal: 12,
              borderRadius: 12,
              // react-native-web adds `hovered` for the mouse.
              backgroundColor: focused ? c.onBar + '1A' : (st as { hovered?: boolean }).hovered || st.pressed ? c.onBar + '0D' : 'transparent',
            })}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta.label}
          >
            <Icon name={meta.icon} color={focused ? c.accent : c.onBarMuted} size={21} />
            <T style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: focused ? c.onBar : c.onBarMuted }}>{tr(meta.label)}</T>
          </Pressable>
        );
      })}
      <View style={{ flex: 1 }} />
      <Pressable
        onPress={() => router.push('/account')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: c.onBar + '0D' }}
        accessibilityRole="button"
        accessibilityLabel={`${tr('Account & sync')}: ${syncText}`}
      >
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: syncOk ? c.save : c.onBarMuted }} />
        <T style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: c.onBar, flex: 1 }}>{syncText}</T>
        <Icon name="sync" color={c.onBarMuted} size={16} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { prefs } = useBudget();
  const { c } = useTheme();
  const wide = useWide();
  if (!prefs.onboarded) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      tabBar={(props) => (wide ? <SideBar {...props} /> : <FloatingTabBar {...props} />)}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.page }, tabBarPosition: wide ? 'left' : 'bottom' }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="add" />
      <Tabs.Screen name="tax" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
