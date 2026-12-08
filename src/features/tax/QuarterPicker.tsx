import { Pressable, View } from 'react-native';

import { tr } from '../../i18n';
import type { Quarter } from '../../lib/tax/modelo130';
import { T } from '../../ui/kit';
import { TAP_MIN, fonts, useTheme } from '../../ui/theme';

/** Q1–Q4 on the blue hero card. Selected = white with Tinta text. */
export function QuarterPicker({ value, onChange }: { value: Quarter; onChange: (q: Quarter) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {([1, 2, 3, 4] as Quarter[]).map((q) => {
        const on = q === value;
        return (
          <Pressable
            key={q}
            onPress={() => onChange(q)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: TAP_MIN,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: on ? '#FFFFFF' : 'transparent',
              backgroundColor: on ? '#FFFFFF' : pressed ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.12)',
            })}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tr('Quarter {q}', { q })}
          >
            <T maxScale={1.15} style={{ fontFamily: fonts.bodyBold, fontSize: 16 }} color={on ? c.ink : '#fff'}>
              Q{q}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
