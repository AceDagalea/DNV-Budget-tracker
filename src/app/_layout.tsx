import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from "@expo-google-fonts/instrument-sans";
import { Manrope_700Bold, Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo } from "react";
import { View } from "react-native";

import { AddSheetProvider } from "../features/AddSheet";
import { AppLock } from "../features/AppLock";
import { ReminderSync } from "../features/ReminderSync";
import { deviceLanguage, setLanguage } from "../i18n";
import { PrivacyProvider } from "../state/privacy";
import { BudgetProvider, useBudget } from "../state/BudgetContext";
import { ToastProvider } from "../ui/Toast";
import { CUENTA, TEXT_SCALES, ThemeContext } from "../ui/theme";
import { SyncProvider } from "../state/SyncContext";

function Themed() {
  const { prefs, ready } = useBudget();
  // Cuenta is light only. Text size scales every piece of text in the app.
  const scale = TEXT_SCALES[prefs.textSize ?? "standard"] ?? 1;
  const theme = useMemo(() => ({ c: CUENTA, scale }), [scale]);
  // Set before anything renders, so every tr() and amount below uses the chosen language.
  const lang = prefs.language ?? deviceLanguage();
  setLanguage(lang);
  if (!ready)
    return <View style={{ flex: 1, backgroundColor: theme.c.page }} />;
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style="dark" />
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

// Keep the Cuenta splash up until the fonts are ready, so text never flashes in the wrong font.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [loaded] = useFonts({
    Manrope_700Bold,
    Manrope_800ExtraBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
  });
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);
  if (!loaded) return null;
  return (
    <BudgetProvider>
      <SyncProvider>
        <Themed />
      </SyncProvider>
    </BudgetProvider>
  );
}
