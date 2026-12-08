import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Linking, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tr } from '../i18n';
import { PRIVACY_POLICY_URL } from '../lib/legal';
import { hasAiConsent, setAiConsent } from '../lib/scan/consent';
import { Icon } from '../ui/Icon';
import { OutlineButton, PrimaryButton, SHEET_BACKDROP, T } from '../ui/kit';
import { TAP_MIN, useTheme } from '../ui/theme';

/** What AI reading does with the file, in plain words. Shown before the first AI scan on a device. */
export const CONSENT_POINTS = [
  'To read it with AI, Cuenta sends the photo or PDF you choose to Anthropic, an AI company in the United States. Only that file is sent, nothing else from your budget.',
  'Cuenta and its scanning server don’t keep the file. Anthropic keeps it only for a limited time and doesn’t use it to train its AI.',
  'You can change your mind any time in Settings › Scanning. Free reading on your phone never sends anything.',
];

/**
 * Asks for consent before the first AI scan on this device. `ensure()` resolves true straight away when
 * the person already agreed; otherwise it shows the dialog and resolves with their answer.
 * Render `dialog` somewhere in the screen.
 */
export function useAiConsent(): { ensure: () => Promise<boolean>; dialog: ReactNode } {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const ensure = useCallback(async () => {
    if (await hasAiConsent()) return true;
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOpen(true);
    });
  }, []);

  const answer = async (ok: boolean) => {
    if (ok) await setAiConsent(true);
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };

  return { ensure, dialog: <AiConsentDialog visible={open} onAnswer={answer} /> };
}

export function AiConsentDialog({ visible, onAnswer }: { visible: boolean; onAnswer: (ok: boolean) => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onAnswer(false)}>
      <View style={{ flex: 1, backgroundColor: SHEET_BACKDROP, justifyContent: 'flex-end', alignItems: 'center' }}>
        <View
          style={{
            backgroundColor: c.page,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            width: '100%',
            maxWidth: 560,
            maxHeight: '92%',
            paddingBottom: insets.bottom + 16,
          }}
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-labelledby="ai-consent-title"
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="sparkle" color={c.icon} size={22} />
              </View>
              <T v="h3" style={{ flex: 1 }} accessibilityRole="header" nativeID="ai-consent-title">
                {tr('Allow AI reading?')}
              </T>
            </View>
            {CONSENT_POINTS.map((p) => (
              <View key={p} style={{ flexDirection: 'row', gap: 10 }}>
                <T v="body" color={c.icon} accessibilityElementsHidden importantForAccessibility="no">
                  •
                </T>
                <T v="body" style={{ flex: 1 }}>
                  {tr(p)}
                </T>
              </View>
            ))}
            {PRIVACY_POLICY_URL ? (
              <Pressable
                onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
                style={{ minHeight: TAP_MIN, justifyContent: 'center' }}
                accessibilityRole="link"
              >
                <T v="bold" color={c.accent} style={{ textDecorationLine: 'underline' }}>
                  {tr('Read the privacy policy')}
                </T>
              </Pressable>
            ) : null}
            <View style={{ gap: 10 }}>
              <PrimaryButton accent label={tr('Allow and continue')} onPress={() => onAnswer(true)} />
              <OutlineButton label={tr('Not now')} onPress={() => onAnswer(false)} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
