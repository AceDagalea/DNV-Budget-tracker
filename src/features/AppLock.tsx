import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';

import { tr } from '../i18n';
import { useBudget } from '../state/BudgetContext';
import { PrimaryButton, T } from '../ui/kit';
import { Logo } from '../ui/Logo';
import { useTheme } from '../ui/theme';

/** Whether this phone can lock the app with Face ID, Touch ID, fingerprint or its passcode. */
export async function canLock(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

export async function unlock(): Promise<boolean> {
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: tr('Unlock Cuenta'), cancelLabel: tr('Cancel') });
    return r.success;
  } catch {
    return false;
  }
}

/**
 * Covers the app with a lock screen when the lock is on: at start and when coming back after
 * more than a minute in the background. Content stays hidden in the app switcher too.
 */
export function AppLock({ children }: { children: ReactNode }) {
  const { prefs } = useBudget();
  const { c } = useTheme();
  const on = !!prefs.lock && Platform.OS !== 'web';
  const [locked, setLocked] = useState(on);
  const away = useRef<number | null>(null);

  const tryUnlock = useCallback(async () => {
    if (await unlock()) setLocked(false);
  }, []);

  useEffect(() => {
    if (!on) return setLocked(false);
    tryUnlock();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now();
      if (s === 'active' && away.current && Date.now() - away.current > 60000) {
        setLocked(true);
        tryUnlock();
      }
    });
    return () => sub.remove();
  }, [on, tryUnlock]);

  if (!on || !locked) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: c.page, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 }}>
      {/* Clear space: a quarter of the logo's width. */}
      <View style={{ padding: 22 }}>
        <Logo size={88} />
      </View>
      <T v="h3">{tr('Cuenta is locked')}</T>
      <View style={{ alignSelf: 'stretch' }}>
        <PrimaryButton label={tr('Unlock')} onPress={tryUnlock} />
      </View>
    </View>
  );
}
