import { useEffect } from 'react';
import { Pressable, StyleSheet, View, AccessibilityInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { Text } from './text';
import { useTheme } from '@/hooks/use-theme';
import { radius, space } from '@/theme';

type Toast = { id: number; text: string; undo?: () => void; tone?: 'ok' | 'error' };
const useToasts = create<{ current: Toast | null; show: (t: Omit<Toast, 'id'>) => void; hide: () => void }>((set) => ({
  current: null,
  show: (t) => { set({ current: { ...t, id: Date.now() } }); AccessibilityInfo.announceForAccessibility(t.text); },
  hide: () => set({ current: null }),
}));
export const toast = (text: string, opts: { undo?: () => void; tone?: 'ok' | 'error' } = {}) => useToasts.getState().show({ text, ...opts });

export function ToastHost() {
  const { current, hide } = useToasts(); const { c } = useTheme(); const insets = useSafeAreaInsets();
  useEffect(() => { if (!current) return; const t = setTimeout(hide, current.undo ? 6000 : 3500); return () => clearTimeout(t); }, [current, hide]);
  if (!current) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 72 }]}>
      <View style={[styles.toast, { backgroundColor: current.tone === 'error' ? c.danger : c.text }]} accessibilityLiveRegion="polite">
        <Text variant="label" style={{ color: c.bg, flex: 1 }}>{current.text}</Text>
        {current.undo ? (
          <Pressable accessibilityRole="button" accessibilityLabel="تراجع" onPress={() => { current.undo?.(); hide(); }} hitSlop={8} style={styles.undo}>
            <Text variant="label" style={{ color: c.primaryContainer }}>تراجع</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'stretch' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card, minHeight: 48 },
  undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
});
