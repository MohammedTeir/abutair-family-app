// D59: the long-press menu for a message: a row of reactions, then actions. A bottom sheet, because Android's Alert shows
// at most three buttons.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHAT_REACTIONS } from '@abutair/shared';
import { Text } from '../text';
import { Icon, type IconName } from '../icon';
import { useTheme } from '@/hooks/use-theme';
import { MIN_TOUCH, radius, space } from '@/theme';

export type SheetAction = { icon: IconName; label: string; onPress: () => void; danger?: boolean };
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export function ActionSheet({ visible, title, mine, onReact, actions, onClose }: { visible: boolean; title?: string; mine?: string | null; onReact?: (emoji: string) => void; actions: SheetAction[]; onClose: () => void }) {
  const { c } = useTheme(); const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق القائمة" />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + space.md }]} accessibilityViewIsModal>
        <View style={[styles.grip, { backgroundColor: c.hairline }]} />
        {title ? <Text variant="caption" color="muted" numberOfLines={2} style={{ paddingHorizontal: space.lg }}>{title}</Text> : null}
        {onReact ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reactions} accessibilityRole="radiogroup" accessibilityLabel="التفاعلات">
            {(expanded ? CHAT_REACTIONS : QUICK_REACTIONS).map((e) => (
              <Pressable key={e} accessibilityRole="radio" accessibilityState={{ checked: mine === e }} accessibilityLabel={`تفاعل ${e}`} onPress={() => { onReact(e); onClose(); }}
                style={[styles.emoji, { backgroundColor: mine === e ? c.primaryContainer : c.bg, borderColor: mine === e ? c.primary : c.hairline }]}>
                <Text style={{ fontSize: 24, lineHeight: 32 }}>{e}</Text>
              </Pressable>
            ))}
            {!expanded ? <Pressable accessibilityRole="button" accessibilityLabel="المزيد من التفاعلات" onPress={() => setExpanded(true)} style={[styles.more, { backgroundColor: c.bg, borderColor: c.hairline }]}>
              <Text style={{ color: c.text, fontSize: 30, lineHeight: 32 }}>+</Text>
            </Pressable> : null}
          </ScrollView>
        ) : null}
        {actions.map((a) => (
          <Pressable key={a.label} accessibilityRole="button" onPress={() => { onClose(); a.onPress(); }} style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.bg }]}>
            <Icon name={a.icon} color={a.danger ? c.danger : c.text} />
            <Text style={{ flex: 1, color: a.danger ? c.danger : c.text }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: space.sm, gap: 2 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: space.sm },
  reactions: { flexDirection: 'row', gap: 8, paddingHorizontal: space.lg, paddingVertical: space.sm },
  emoji: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  more: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
});
