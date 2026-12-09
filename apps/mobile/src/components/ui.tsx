import { Children, type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle, type StyleProp, ScrollView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Text } from './text';
import { Icon, type IconName } from './icon';
import { Button } from './button';
import { useTheme } from '@/hooks/use-theme';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { MIN_TOUCH, radius, space } from '@/theme';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { isRTL } from '@/lib/rtl';
import { useSession } from '@/lib/session';
import { usePrefs } from '@/lib/prefs';
import { mediaUrl } from '@/lib/media';

export function Card({ children, style, onPress, label, tone = 'surface' }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string; tone?: 'surface' | 'container' }) {
  const { c } = useTheme();
  const s = [styles.card, { backgroundColor: tone === 'container' ? c.primaryContainer : c.surface, borderColor: tone === 'container' ? 'transparent' : c.hairline }, style];
  if (!onPress) return <View style={s}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s, pressed && { opacity: 0.85 }]}>{children}</Pressable>;
}

const BADGE: Record<string, { icon: IconName; label: string; color: 'text' | 'warning' | 'accent' | 'primary' | 'muted' }> = {
  orphan: { icon: 'orphan', label: 'يتيم', color: 'warning' },
  orphan_both: { icon: 'orphan', label: 'فاقد الأبوين', color: 'warning' },
  orphan_mother: { icon: 'orphan', label: 'فاقد الأم', color: 'muted' },
  widow: { icon: 'widow', label: 'أرملة', color: 'text' },
  martyr: { icon: 'martyr', label: 'شهيد', color: 'text' },
  deceased: { icon: 'deceased', label: 'متوفى', color: 'text' },
  sponsored: { icon: 'sponsored', label: 'مكفول', color: 'primary' },
  unsponsored: { icon: 'unsponsored', label: 'غير مكفول', color: 'accent' },
  outside: { icon: 'branch', label: 'من خارج العائلة', color: 'muted' },
  adminOnly: { icon: 'lock', label: 'للمشرفين فقط', color: 'muted' },
};
export type BadgeKind = keyof typeof BADGE;
/** Status badge: always icon + word (never colour alone). */
export function Badge({ kind, text }: { kind: BadgeKind; text?: string }) {
  const { c } = useTheme(); const b = BADGE[kind];
  return (
    <View style={[styles.badge, { backgroundColor: c[b.color] + '17' }]} accessible accessibilityLabel={text ?? b.label}>
      <Icon name={b.icon} size={14} color={c[b.color]} />
      <Text variant="caption" style={{ color: c[b.color], fontFamily: 'IBMPlexSansArabic_500Medium' }}>{text ?? b.label}</Text>
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={[styles.chip, { backgroundColor: selected ? c.primary : 'transparent', borderColor: selected ? c.primary : c.border }]}>
      <Text variant="label" style={{ color: selected ? c.onPrimary : c.text }}>{label}</Text>
    </Pressable>
  );
}
/** A row of chips that scrolls sideways. When it is wider than the screen, its far edge fades so it reads as more to see, not cut off. */
export function ChipRow({ children }: { children: ReactNode }) {
  const { c } = useTheme(); const [box, setBox] = useState(0); const [content, setContent] = useState(0);
  const more = content > box + 4;
  const edge = isRTL() ? { left: 0 } : { right: 0 };
  return (
    <View onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.chipRow} onContentSizeChange={(w) => setContent(w)}>{children}</ScrollView>
      {more ? (
        <Svg pointerEvents="none" width={36} height="100%" style={[{ position: 'absolute', top: 0, bottom: 0 }, edge]}>
          <Defs><LinearGradient id="chipfade" x1={isRTL() ? '0' : '1'} y1="0" x2={isRTL() ? '1' : '0'} y2="0"><Stop offset="0" stopColor={c.bg} stopOpacity="1" /><Stop offset="1" stopColor={c.bg} stopOpacity="0" /></LinearGradient></Defs>
          <Rect x="0" y="0" width="36" height="100%" fill="url(#chipfade)" />
        </Svg>
      ) : null}
    </View>
  );
}

export function Skeleton({ width = '100%', height = 14, style }: { width?: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme(); const reduce = useReduceMotion();
  const o = useSharedValue(1);
  useEffect(() => { if (!reduce) o.value = withRepeat(withTiming(0.5, { duration: 700 }), -1, true); }, [reduce, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: 6, backgroundColor: c.skeleton }, a, style]} />;
}
/** Skeleton shaped like a list of cards (title + meta). */
export function SkeletonList({ count = 4, label = 'جارٍ التحميل' }: { count?: number; label?: string }) {
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" style={{ gap: space.md }}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}><Skeleton width="30%" height={12} /><Skeleton width="80%" height={16} style={{ marginTop: 10 }} /><Skeleton width="45%" height={12} style={{ marginTop: 10 }} /></Card>
      ))}
    </View>
  );
}

export function EmptyState({ icon, title, body, action, compact }: { icon: IconName; title: string; body?: string; action?: { label: string; onPress: () => void }; compact?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.state, compact && { padding: space.lg, gap: space.sm }]} accessible={!action} accessibilityLabel={`${title}. ${body ?? ''}`}>
      <Icon name={icon} size={48} color={c.muted} />
      <Text variant="heading" align="center">{title}</Text>
      {body ? <Text color="muted" align="center">{body}</Text> : null}
      {action ? <Button label={action.label} onPress={action.onPress} variant="secondary" /> : null}
    </View>
  );
}
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { c } = useTheme();
  return (
    <View style={styles.state}>
      <Icon name="alert" size={48} color={c.danger} />
      <Text variant="heading" align="center" accessibilityRole="alert">{message}</Text>
      <Button label="إعادة المحاولة" icon="retry" onPress={onRetry} variant="secondary" />
    </View>
  );
}

export function ListRow({ title, subtitle, onPress, icon, right, badges, label, leading }: { title: string; subtitle?: string; onPress?: () => void; icon?: IconName; right?: ReactNode; badges?: ReactNode; label?: string; leading?: ReactNode }) {
  const { c } = useTheme();
  const body = (
    <View style={styles.row}>
      {leading ?? (icon ? <View style={[styles.rowIcon, { backgroundColor: c.primaryContainer }]}><Icon name={icon} size={22} color={c.onPrimaryContainer} /></View> : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading" numberOfLines={2}>{title}</Text>
        {subtitle ? <Text variant="caption" color="muted">{subtitle}</Text> : null}
        {badges ? <View style={styles.badges}>{badges}</View> : null}
      </View>
      {right}
      {onPress ? <Icon name="back" size={18} color={c.muted} /> : null}
    </View>
  );
  if (!onPress) return <View style={[styles.rowWrap, { borderColor: c.hairline }]}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? [title, subtitle].filter(Boolean).join('، ')} onPress={onPress}
      style={({ pressed }) => [styles.rowWrap, { borderColor: c.hairline, backgroundColor: pressed ? c.primaryContainer : 'transparent' }]}>
      {body}
    </Pressable>
  );
}
export function StatTile({ value, label, tone, onPress, icon }: { value: number | string; label: string; tone?: 'accent' | 'warning'; onPress?: () => void; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <Card onPress={onPress} label={`${label}: ${value}`} style={[styles.stat, tone && { borderColor: c[tone], borderWidth: 1.5 }]}>
      <View style={styles.statTop}>
        <Text variant="display" style={tone ? { color: c[tone] } : value === 0 ? { color: c.muted } : undefined}>{value}</Text>
        {icon ? <View style={[styles.statIcon, { backgroundColor: tone ? c.bg : c.primaryContainer }]}><Icon name={icon} size={20} color={tone ? c[tone] : c.onPrimaryContainer} /></View> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Text variant="label" color="muted" style={{ flexShrink: 1 }}>{label}</Text>
        {onPress ? <Icon name="back" size={14} color={c.muted} /> : null}
      </View>
    </Card>
  );
}
/** A label and its value on one line (person and file details). Group several in a Card with gap 0. */
export function InfoRow({ icon, label, value, last }: { icon?: IconName; label: string; value: ReactNode; last?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.info, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline }]} accessible accessibilityLabel={typeof value === 'string' ? `${label}: ${value}` : undefined}>
      {icon ? <Icon name={icon} size={18} color={c.muted} /> : null}
      <Text variant="label" color="muted" style={{ minWidth: 92 }}>{label}</Text>
      {typeof value === 'string' ? <Text style={{ flex: 1 }}>{value}</Text> : <View style={{ flex: 1 }}>{value}</View>}
    </View>
  );
}
export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return <View style={styles.section}><Text variant="heading" accessibilityRole="header">{children}</Text>{action}</View>;
}
/** Initials, or the person's photo (D46: men only, set by themselves or, for the departed, by a rep). Data saver shows initials. */
export function Avatar({ name, size = 40, photoId, strong }: { name: string; size?: number; photoId?: string | null; strong?: boolean }) {
  const { c } = useTheme();
  const token = useSession((s) => s.tokens?.accessToken);
  const dataSaver = usePrefs((s) => s.dataSaver);
  // A small picture (the chat's مجالس style) has room for one letter only.
  const initials = name.trim().split(/\s+/).slice(0, size < 36 ? 1 : 2).map((w) => w[0]).join(' ');
  if (photoId && token && !dataSaver) {
    return <Image source={{ uri: mediaUrl(photoId), headers: { authorization: `Bearer ${token}` }, cacheKey: `media:${photoId}` }} cachePolicy="disk" accessibilityLabel={`صورة ${name}`} accessible style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.primaryContainer }} transition={120} />;
  }
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: strong ? c.primary : c.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text variant="label" numberOfLines={1} style={{ color: strong ? c.onPrimary : c.onPrimaryContainer }}>{initials}</Text></View>;
}
/** D80: rows that belong together in one card, divided by hairlines (household members, close family, protected data). */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.hairline }, style]}>
      {items.map((child, i) => <View key={i} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline } : undefined}>{child}</View>)}
    </View>
  );
}
/** A small muted heading above a Group. */
export function GroupTitle({ children }: { children: string }) {
  return <Text variant="label" color="muted" accessibilityRole="header" style={styles.groupTitle}>{children}</Text>;
}
/** One row inside a Group: something at the start (picture or icon), title, subtitle, badges, and a chevron when it opens something. */
export function GroupRow({ title, subtitle, onPress, icon, leading, badges, right, label, tone, testID, chevron = true }: { title: string; subtitle?: ReactNode; onPress?: () => void; icon?: IconName; leading?: ReactNode; badges?: ReactNode; right?: ReactNode; label?: string; tone?: 'primary'; testID?: string; chevron?: boolean }) {
  const { c } = useTheme();
  const col = tone ? c[tone] : undefined;
  const body = (pressed: boolean) => (
    <View style={[styles.groupRow, pressed && { backgroundColor: c.primaryContainer }]}>
      {leading ?? (icon ? <Icon name={icon} size={22} color={col ?? c.muted} /> : null)}
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label" style={[{ fontSize: 15, lineHeight: 22 }, col ? { color: col } : null]} numberOfLines={2}>{title}</Text>
        {typeof subtitle === 'string' ? <Text variant="caption" color="muted">{subtitle}</Text> : subtitle}
        {badges ? <View style={styles.badges}>{badges}</View> : null}
      </View>
      {right}
      {onPress && chevron ? <Icon name="back" size={18} color={col ?? c.muted} /> : null}
    </View>
  );
  if (!onPress) return <View accessible accessibilityLabel={label ?? [title, typeof subtitle === 'string' ? subtitle : ''].filter(Boolean).join('، ')}>{body(false)}</View>;
  return <Pressable accessibilityRole="button" testID={testID} accessibilityLabel={label ?? [title, typeof subtitle === 'string' ? subtitle : ''].filter(Boolean).join('، ')} onPress={onPress}>{({ pressed }) => body(pressed)}</Pressable>;
}
export function Notice({ icon = 'lock', text }: { icon?: IconName; text: string }) {
  const { c } = useTheme();
  return <View style={[styles.notice, { backgroundColor: c.primaryContainer }]}><Icon name={icon} size={18} color={c.onPrimaryContainer} /><Text variant="caption" style={{ color: c.onPrimaryContainer, flex: 1 }}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, padding: space.md },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2, alignSelf: 'flex-start' },
  chip: { minHeight: 40, borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: space.md, justifyContent: 'center' },
  chipRow: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  state: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xxl, flexGrow: 1 },
  rowWrap: { borderBottomWidth: StyleSheet.hairlineWidth, minHeight: MIN_TOUCH + 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  stat: { flex: 1, minWidth: 140, gap: 2 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  statIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  info: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: MIN_TOUCH, paddingVertical: space.sm },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.lg, marginBottom: space.sm },
  group: { borderRadius: radius.card, borderWidth: 1, overflow: 'hidden' },
  groupTitle: { fontFamily: 'IBMPlexSansArabic_700Bold', marginTop: space.md, marginBottom: -space.xs },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: MIN_TOUCH + 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.input, padding: space.md },
});
