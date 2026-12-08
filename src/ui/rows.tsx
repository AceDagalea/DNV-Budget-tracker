import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { Icon } from './Icon';
import { Card, IconButton, T } from './kit';
import { useTheme } from './theme';

/** Screen title with a back button, and an optional action on the right. */
export function PageHeader({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <T v="title" style={{ flex: 1, fontSize: 24 }} numberOfLines={1}>
        {title}
      </T>
      {right}
    </View>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <T v="label" style={{ marginHorizontal: 4 }}>
        {title}
      </T>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 14 }}>{children}</Card>
    </View>
  );
}

export function Row({
  icon,
  color,
  title,
  sub,
  value,
  onPress,
  danger,
  children,
  last,
}: {
  icon: string;
  color: string;
  title: string;
  sub?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  children?: ReactNode;
  last?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [{ paddingVertical: 12, gap: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} color={color} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="bold" style={{ fontSize: 14 }} color={danger ? c.danger : c.ink}>
            {title}
          </T>
          {sub && <T v="sub">{sub}</T>}
        </View>
        {value ? (
          <T v="sub" numberOfLines={1} style={{ maxWidth: 150 }}>
            {value}
          </T>
        ) : null}
        {onPress && <Icon name="chevronRight" color={c.muted} size={16} />}
      </View>
      {children && <View style={{ paddingLeft: 46 }}>{children}</View>}
    </Pressable>
  );
}

/** A label and value on one line, value right-aligned. */
export function Line({ label, value, bold, color }: { label: string; value: string; bold?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 }}>
      <T v={bold ? 'bold' : 'body'} style={{ flex: 1, fontSize: 14 }} color={color}>
        {label}
      </T>
      <T v="amount" style={{ fontSize: 14 }} color={color}>
        {value}
      </T>
    </View>
  );
}
