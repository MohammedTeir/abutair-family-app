import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './text';
import { Icon } from './icon';
import { useTheme } from '@/hooks/use-theme';
import { useOnline } from '@/lib/net';
import { useOutbox } from '@/lib/outbox';
import { space } from '@/theme';

export function OfflineBanner() {
  const online = useOnline(); const { c } = useTheme(); const pending = useOutbox((s) => s.items.filter((i) => !i.failed).length);
  if (online) return null;
  return (
    <View style={[styles.banner, { backgroundColor: c.warning }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="offline" size={18} color={c.surface} />
      <Text variant="caption" style={{ color: c.surface, flex: 1 }}>
        غير متصل — تعرض آخر نسخة محفوظة{pending ? `، و${pending} بانتظار الإرسال` : ''}
      </Text>
    </View>
  );
}
/** Keeps the focused field and the footer above the keyboard. The app draws edge-to-edge, so Android no longer shrinks the
 *  window for the keyboard: pad above it on both platforms. The offset is where this box starts on the display (below the
 *  header), measured once laid out. */
export function KeyboardBox({ children, bg }: { children: ReactNode; bg?: string }) {
  const { c } = useTheme(); const box = useRef<ComponentRef<typeof View>>(null); const [top, setTop] = useState(0);
  return (
    <View ref={box} style={{ flex: 1, backgroundColor: bg ?? c.bg }} onLayout={() => box.current?.measureInWindow((_x, y) => setTop((t) => (Math.abs(t - y) > 1 ? y : t)))}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={top}>{children}</KeyboardAvoidingView>
    </View>
  );
}
/** Max content width on tablets so lines stay readable. */
export function useContentWidth() { const { width } = useWindowDimensions(); return { tablet: width >= 768, maxWidth: 720 }; }

export function Screen({ children, scroll = true, refreshing, onRefresh, padded = true, footer, edges = false }: { children: ReactNode; scroll?: boolean; refreshing?: boolean; onRefresh?: () => void; padded?: boolean; footer?: ReactNode; edges?: boolean }) {
  const { c } = useTheme(); const insets = useSafeAreaInsets(); const { maxWidth } = useContentWidth();
  const inner = <View style={[{ width: '100%', maxWidth, alignSelf: 'center' }, padded && { padding: space.lg, gap: space.md }]}>{children}</View>;
  return (
    <KeyboardBox>
      <View style={{ paddingTop: edges ? insets.top : 0 }}><OfflineBanner /></View>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: space.xxl + (footer ? 0 : insets.bottom) }}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.primary} colors={[c.primary]} /> : undefined}>
          {inner}
        </ScrollView>
      ) : <View style={{ flex: 1 }}>{inner}</View>}
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.md, backgroundColor: c.surface, borderTopColor: c.hairline }]}><View style={{ width: '100%', maxWidth, alignSelf: 'center', gap: space.sm }}>{footer}</View></View> : null}
    </KeyboardBox>
  );
}
const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
