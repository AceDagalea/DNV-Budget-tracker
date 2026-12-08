import { Pressable, View } from 'react-native';

import { tr } from '../../i18n';
import type { Quarter } from '../../lib/tax/modelo130';
import { T } from '../../ui/kit';
import { fonts, useTheme } from '../../ui/theme';

/** Q1–Q4 on the dark hero card. */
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
            style={{ flex: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center', backgroundColor: on ? c.accent : 'rgba(255,255,255,0.1)' }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tr('Quarter {q}', { q })}
          >
            <T style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: '#fff' }}>Q{q}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
