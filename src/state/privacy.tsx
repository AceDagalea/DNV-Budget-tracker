import { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

import { setAmountsHidden } from '../lib/money';
import { useBudget } from './BudgetContext';

type Privacy = { hidden: boolean; toggle: () => void; peek: (on: boolean) => void };
const Ctx = createContext<Privacy>({ hidden: false, toggle: () => {}, peek: () => {} });
export const usePrivacy = () => useContext(Ctx);

/**
 * Privacy mode: amounts show as dots everywhere (formatEuro reads the flag). The setting is kept on
 * this phone; holding the eye button shows the amounts for as long as it's held.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const { prefs, setPrefs } = useBudget();
  const [peeking, setPeeking] = useState(false);
  // When hidden, cover the screen while the app is in the background so the app switcher preview
  // doesn't show figures either (iOS takes its snapshot in the 'inactive' state).
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => setAway(s !== 'active'));
    return () => sub.remove();
  }, []);
  const hidden = !!prefs.hideAmounts && !peeking;
  // Set during render so every amount below uses it straight away.
  setAmountsHidden(hidden);
  return (
    <Ctx.Provider value={{ hidden: !!prefs.hideAmounts, toggle: () => setPrefs({ hideAmounts: !prefs.hideAmounts }), peek: setPeeking }}>
      {children}
      {away && prefs.hideAmounts ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0E3B4F' }]} /> : null}
    </Ctx.Provider>
  );
}
