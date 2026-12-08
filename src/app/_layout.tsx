import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import {
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { useColorScheme, View } from "react-native";

import { AddSheetProvider } from "../features/AddSheet";
import { AppLock } from "../features/AppLock";
import { ReminderSync } from "../features/ReminderSync";
import { deviceLanguage, setLanguage } from "../i18n";
import { PrivacyProvider } from "../state/privacy";
import { BudgetProvider, useBudget } from "../state/BudgetContext";
import { ToastProvider } from "../ui/Toast";
import { SchemeId, ThemeContext, palette } from "../ui/theme";
import { SyncProvider } from "../state/SyncContext";

function Themed() {
  const { prefs, ready } = useBudget();
  const system = useColorScheme();
  const isDark =
    prefs.appearance === "dark" ||
    (prefs.appearance === "system" && system === "dark");
  const scheme = prefs.theme as SchemeId | undefined;
  const theme = useMemo(
    () => ({ c: palette(scheme, isDark), dark: isDark }),
    [scheme, isDark],
  );
  // Set before anything renders, so every tr() and amount below uses the chosen language.
  const lang = prefs.language ?? deviceLanguage();
  setLanguage(lang);
  if (!ready)
    return <View style={{ flex: 1, backgroundColor: theme.c.page }} />;
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <ToastProvider key={lang}>
        <PrivacyProvider>
          <AppLock>
            <AddSheetProvider>
              <ReminderSync />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: theme.c.page },
                }}
              >
                <Stack.Screen name="(tabs)" />
                <Stack.Screen
                  name="onboarding"
                  options={{ gestureEnabled: false }}
                />
              </Stack>
            </AddSheetProvider>
          </AppLock>
        </PrivacyProvider>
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
