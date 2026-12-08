import { Redirect, Tabs, router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddSheet } from '../../features/AddSheet';
import { useBudget } from '../../state/BudgetContext';
import { useSync } from '../../state/SyncContext';
import { Icon } from '../../ui/Icon';
import { NAV_HEIGHT, T, isHovered } from '../../ui/kit';
import { Lockup } from '../../ui/Logo';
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

/** Floating Tinta pill: Home, Budget, +, Tax, Settings. The active item is saffron; the + is a 56px saffron square. */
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
        height: NAV_HEIGHT,
        borderRadius: 22,
        backgroundColor: c.bar,
        flexDirection: 'row',
        alignItems: 'center',
        shadowColor: c.shadow,
        shadowOpacity: 0.2,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8,
      }}
    >
      {state.routes.map((route, index) => {
        if (route.name === 'add')
          return (
            <View key={route.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' }}>
              <Pressable
                onPress={() => openSheet()}
                style={({ pressed }) => ({
                  width: 56,
                  height: 56,
                  borderRadius: 18,
                  backgroundColor: c.cta,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.85 : 1,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                })}
                accessibilityRole="button"
                accessibilityLabel={tr('Add')}
              >
                <Icon name="plus" color={c.onCta} size={28} strokeWidth={2.8} />
              </Pressable>
            </View>
          );
        const meta = TABS[route.name];
        if (!meta) return null;
        const focused = state.index === index;
        const color = focused ? c.cta : c.onBarMuted;
        return (
          <Pressable
            key={route.key}
            onPress={() => !focused && navigateToTab(route.key)}
            style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tr(meta.label)}
          >
            <Icon name={meta.icon} color={color} size={24} strokeWidth={focused ? 2.4 : 2} />
            {/* Labels grow with Text size only up to 115%, so all five still fit side by side. */}
            <T
              numberOfLines={1}
              adjustsFontSizeToFit
              maxScale={1.15}
              style={{ fontFamily: focused ? fonts.bodyBold : fonts.bodySemi, fontSize: 12, lineHeight: 16, color }}
            >
              {tr(meta.label)}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Sidebar for computers (the web app): Tinta, with the logo, the pages, an Add spending button and the sync state. */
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
    <View style={{ width: SIDEBAR_WIDTH, backgroundColor: c.bar, paddingVertical: 28, paddingHorizontal: 16, gap: 4 }} accessibilityRole="navigation">
      {/* Clear space around the logo: at least a quarter of its width. */}
      <View style={{ paddingHorizontal: 10, paddingBottom: 24 }}>
        <Lockup size={28} onDark />
      </View>
      <Pressable
        onPress={() => openSheet({ kind: 'oneOffs' })}
        style={(st) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          minHeight: 52,
          backgroundColor: c.cta,
          borderRadius: 14,
          paddingHorizontal: 14,
          marginBottom: 20,
          opacity: st.pressed ? 0.85 : 1,
          // A slightly deeper saffron on hover.
          filter: isHovered(st) ? 'brightness(0.95)' : undefined,
        })}
        accessibilityRole="button"
        accessibilityLabel={tr('Add spending')}
      >
        <Icon name="plus" color={c.onCta} size={22} strokeWidth={2.8} />
        <T style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: c.onCta }}>{tr('Add spending')}</T>
      </Pressable>
      {state.routes.map((route, index) => {
        const meta = TABS[route.name];
        if (!meta) return null;
        const focused = state.index === index;
        const label = route.name === 'index' ? 'Overview' : meta.label;
        return (
          <Pressable
            key={route.key}
            onPress={() => !focused && navigateToTab(route.key)}
            style={(st) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              minHeight: 52,
              paddingHorizontal: 14,
              borderRadius: 12,
              backgroundColor: focused ? 'rgba(242,178,51,0.14)' : isHovered(st) || st.pressed ? 'rgba(255,255,255,0.08)' : 'transparent',
            })}
            accessibilityRole="link"
            accessibilityState={{ selected: focused }}
            aria-current={focused ? 'page' : undefined}
            accessibilityLabel={tr(label)}
          >
            {focused && <View style={{ position: 'absolute', left: 0, top: 12, bottom: 12, width: 4, borderRadius: 2, backgroundColor: c.cta }} />}
            <Icon name={meta.icon} color={focused ? c.cta : c.onBarMuted} size={22} strokeWidth={focused ? 2.4 : 2} />
            <T style={{ fontFamily: focused ? fonts.bodyBold : fonts.bodySemi, fontSize: 16, color: focused ? c.cta : c.onBar }}>{tr(label)}</T>
          </Pressable>
        );
      })}
      <View style={{ flex: 1 }} />
      <Pressable
        onPress={() => router.push('/account')}
        style={(st) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 52,
          paddingHorizontal: 14,
          borderRadius: 12,
          backgroundColor: isHovered(st) ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)',
        })}
        accessibilityRole="button"
        accessibilityLabel={`${tr('Account & sync')}: ${syncText}`}
      >
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: syncOk ? '#5FD08F' : c.onBarMuted }} />
        <T style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: c.onBar, flex: 1 }}>{syncText}</T>
        <Icon name="sync" color={c.onBarMuted} size={18} />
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
