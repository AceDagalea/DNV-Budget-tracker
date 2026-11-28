import { Pressable, View } from 'react-native';

import { useBudget } from '../state/BudgetContext';
import { Icon } from './Icon';
import { T } from './kit';
import { DEFAULT_SCHEME, SCHEMES, SchemeId, cardShadow, useTheme } from './theme';

/** Colour scheme cards, each previewing its hero, accent and saving colours. Saves straight to prefs. */
export function SchemePicker() {
  const { c, dark } = useTheme();
  const { prefs, setPrefs } = useBudget();
  const current = (prefs.theme as SchemeId | undefined) ?? DEFAULT_SCHEME;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {(Object.keys(SCHEMES) as SchemeId[]).map((id) => {
        const s = SCHEMES[id];
        const p = dark ? s.dark : s.light;
        const on = id === current;
        return (
          <Pressable
            key={id}
            onPress={() => setPrefs({ theme: id })}
            style={[
              {
                flexBasis: '47%',
                flexGrow: 1,
                backgroundColor: c.card,
                borderRadius: 16,
                padding: 10,
                gap: 8,
                borderWidth: 2,
                borderColor: on ? c.accent : 'transparent',
              },
              cardShadow(c),
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${s.label} colours`}
          >
            <View
              style={{
                height: 34,
                borderRadius: 10,
                backgroundColor: p.pine,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                gap: 5,
              }}
            >
              {[p.accent, p.tax, p.save, p.ana].map((col, i) => (
                <View
                  key={i}
                  style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: col, borderWidth: 1.5, borderColor: p.pine }}
                />
              ))}
              <View style={{ flex: 1 }} />
              {on && <Icon name="check" color="#fff" size={16} strokeWidth={3} />}
            </View>
            <View>
              <T v="bold" style={{ fontSize: 14 }}>
                {s.label}
              </T>
              <T v="sub" style={{ fontSize: 12 }} numberOfLines={1}>
                {s.hint}
              </T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
