// D59: the long-press menu for a message: a row of reactions, then actions. A bottom sheet, because Android's Alert shows
// at most three buttons.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHAT_REACTIONS } from '@abutair/shared';
import { Text } from '../text';
import { Icon, type IconName } from '../icon';
import { useTheme } from '@/hooks/use-theme';
import { MIN_TOUCH, radius, space } from '@/theme';

export type SheetAction = { icon: IconName; label: string; onPress: () => void; danger?: boolean };
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;
const RECENT_REACTIONS_KEY = 'chat.recent-reactions.v1';
type ReactionUsage = { emoji: string; count: number; lastUsed: number };

export function ActionSheet({ visible, title, mine, onReact, actions, onClose }: { visible: boolean; title?: string; mine?: string | null; onReact?: (emoji: string) => void; actions: SheetAction[]; onClose: () => void }) {
  const { c } = useTheme(); const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [customEmoji, setCustomEmoji] = useState('');
  const [reactionUsage, setReactionUsage] = useState<ReactionUsage[]>([]);
  const quickReactions = [...reactionUsage.sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed).map((item) => item.emoji), ...QUICK_REACTIONS]
    .filter((emoji, i, all) => all.indexOf(emoji) === i).slice(0, 6);
  const rememberReaction = (emoji: string) => {
    const now = Date.now();
    const next = [...reactionUsage.filter((item) => item.emoji !== emoji), { emoji, count: (reactionUsage.find((item) => item.emoji === emoji)?.count ?? 0) + 1, lastUsed: now }]
      .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed).slice(0, 12);
    setReactionUsage(next);
    AsyncStorage.setItem(RECENT_REACTIONS_KEY, JSON.stringify(next)).catch(() => {});
  };
  const reactWith = (emoji: string) => { rememberReaction(emoji); onReact?.(emoji); onClose(); };
  const submitCustom = () => {
    const emoji = customEmoji.trim();
    if (!emoji || !onReact) return;
    reactWith(emoji); setCustomEmoji('');
  };
  useEffect(() => {
    AsyncStorage.getItem(RECENT_REACTIONS_KEY).then((value) => {
      if (!value) return;
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
          const usage = parsed.filter((item): item is ReactionUsage => item && typeof item.emoji === 'string' && typeof item.count === 'number' && typeof item.lastUsed === 'number').slice(0, 12);
          setReactionUsage(usage);
        }
      } catch { /* ignore a corrupted local preference */ }
    }).catch(() => {});
  }, []);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق القائمة" />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + space.md }]} accessibilityViewIsModal>
        <View style={[styles.grip, { backgroundColor: c.hairline }]} />
        {title ? <Text variant="caption" color="muted" numberOfLines={2} style={{ paddingHorizontal: space.lg }}>{title}</Text> : null}
        {onReact ? (
          <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reactions} accessibilityRole="radiogroup" accessibilityLabel="التفاعلات">
            {(expanded ? CHAT_REACTIONS : quickReactions).map((e) => (
              <Pressable key={e} accessibilityRole="radio" accessibilityState={{ checked: mine === e }} accessibilityLabel={`تفاعل ${e}`} onPress={() => reactWith(e)}
                style={[styles.emoji, { backgroundColor: mine === e ? c.primaryContainer : c.bg, borderColor: mine === e ? c.primary : c.hairline }]}>
                <Text style={{ fontSize: 24, lineHeight: 32 }}>{e}</Text>
              </Pressable>
            ))}
            {!expanded ? <Pressable accessibilityRole="button" accessibilityLabel="المزيد من التفاعلات" onPress={() => setExpanded(true)} style={[styles.more, { backgroundColor: c.bg, borderColor: c.hairline }]}>
              <Text style={{ color: c.text, fontSize: 30, lineHeight: 32 }}>+</Text>
            </Pressable> : null}
          </ScrollView>
          {expanded ? <View style={styles.customReaction}>
            <TextInput autoFocus value={customEmoji} onChangeText={setCustomEmoji} onSubmitEditing={submitCustom} returnKeyType="done" placeholder="اكتب أو اختر إيموجي من الكيبورد…" placeholderTextColor={c.muted}
              accessibilityLabel="إيموجي مخصص" style={[styles.customInput, { color: c.text, backgroundColor: c.bg, borderColor: c.hairline }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="إضافة الإيموجي" disabled={!customEmoji.trim()} onPress={submitCustom}
              style={[styles.addEmoji, { backgroundColor: customEmoji.trim() ? c.primary : c.hairline }]}>
              <Text style={{ color: customEmoji.trim() ? c.onPrimary : c.muted }}>إضافة</Text>
            </Pressable>
          </View> : null}
          </>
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
  customReaction: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm },
  customInput: { flex: 1, minHeight: MIN_TOUCH, borderWidth: 1, borderRadius: radius.input, paddingHorizontal: space.md, writingDirection: 'rtl' },
  addEmoji: { minHeight: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
});
