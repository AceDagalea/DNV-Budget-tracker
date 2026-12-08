import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from './kit';
import { fonts, useTheme } from './theme';
import { tr } from '../i18n';

type ToastFn = (message: string, undo?: () => void) => void;
const ToastContext = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastContext);

/** A short message above the tab bar, with an optional Undo. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast(null));
  }, [anim]);

  const show = useCallback<ToastFn>(
    (message, undo) => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, undo });
      Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      timer.current = setTimeout(hide, 4000);
    },
    [anim, hide],
  );
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 14,
            right: 14,
            bottom: insets.bottom + 96,
            opacity: anim,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          }}
        >
          <View
            style={{
              backgroundColor: c.ink,
              borderRadius: 14,
              paddingVertical: 12,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
            accessibilityLiveRegion="polite"
          >
            <T v="bold" color={c.card} style={{ flex: 1, fontSize: 16 }}>
              {toast.message}
            </T>
            {toast.undo && (
              <Pressable
                onPress={() => {
                  toast.undo?.();
                  hide();
                }}
                accessibilityRole="button"
                hitSlop={10}
              >
                <T v="bold" color={c.accent} style={{ fontFamily: fonts.bodyHeavy, fontSize: 16 }}>
                  {tr('Undo')}
                </T>
              </Pressable>
            )}
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}
