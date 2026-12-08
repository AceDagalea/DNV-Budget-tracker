import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { useColorScheme, View } from 'react-native';

import { AddSheetProvider } from '../features/AddSheet';
import { BudgetProvider, useBudget } from '../state/BudgetContext';
import { SyncProvider } from '../state/SyncContext';
import { ToastProvider } from '../ui/Toast';
import { SchemeId, ThemeContext, palette } from '../ui/theme';

function Themed() {
  const { prefs, ready } = useBudget();
  const system = useColorScheme();
  const isDark = prefs.appearance === 'dark' || (prefs.appearance === 'system' && system === 'dark');
  const scheme = prefs.theme as SchemeId | undefined;
  const theme = useMemo(() => ({ c: palette(scheme, isDark), dark: isDark }), [scheme, isDark]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.c.page }} />;
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ToastProvider>
        <AddSheetProvider>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.c.page } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          </Stack>
        </AddSheetProvider>
      </ToastProvider>
    </ThemeContext.Provider>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  if (!loaded) return null;
  return (
    <BudgetProvider>
      <SyncProvider>
        <Themed />
      </SyncProvider>
    </BudgetProvider>
  );
}
