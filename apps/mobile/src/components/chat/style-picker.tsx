// D75: pick the chat style. Each choice shows a small sample of its own colors, in the current light or dark mode.
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { useTheme } from '@/hooks/use-theme';
import { usePrefs } from '@/lib/prefs';
import { CHAT_STYLES, chatSkin } from '@/lib/chat-skin';
import { font, space } from '@/theme';

export function ChatStylePicker() {
  const { c, dark } = useTheme();
  const { chatStyle, setChatStyle } = usePrefs();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="شكل المحادثات">
      {CHAT_STYLES.map((s) => {
        const sk = chatSkin(s.id, c, dark); const on = chatStyle === s.id;
        return (
          <Pressable key={s.id} onPress={() => setChatStyle(s.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${s.label}: ${s.hint}`}
            style={[styles.card, { borderColor: on ? c.primary : c.hairline, borderWidth: on ? 2 : 1, backgroundColor: c.surface }]} testID={`chat-style-${s.id}`}>
            <View style={[styles.sample, { backgroundColor: sk.bg }]}>
              {sk.header ? <View style={{ height: 10, backgroundColor: sk.header.bg }} /> : null}
              {sk.stitch ? <View style={{ height: 3, marginTop: 3, marginHorizontal: 6, borderTopWidth: 2, borderStyle: 'dashed', borderColor: sk.stitch }} /> : null}
              <View style={{ padding: 6, gap: 4, flex: 1, justifyContent: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, alignSelf: 'flex-end' }}>
                  <View style={[styles.b, { width: 46, backgroundColor: sk.otherBg, borderRadius: sk.radius / 2.5, borderWidth: sk.otherBorder ? 1 : 0, borderColor: sk.otherBorder ?? 'transparent' }]} />
                  {sk.avatars ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: sk.names[2] }} /> : null}
                </View>
                <View style={[styles.b, { width: 52, alignSelf: 'flex-start', backgroundColor: sk.mineBg, borderRadius: sk.radius / 2.5 }]} />
                <View style={[styles.b, { width: 34, alignSelf: 'flex-start', backgroundColor: sk.mineBg, borderRadius: sk.radius / 2.5 }]} />
              </View>
            </View>
            <Text variant="label" style={{ fontFamily: on ? font.bold : font.medium, color: on ? c.primary : c.text }}>{s.label}</Text>
            <Text variant="caption" color="muted" numberOfLines={2}>{s.hint}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { width: '48%', flexGrow: 1, borderRadius: 12, padding: space.sm, gap: 2, minHeight: 48 },
  sample: { height: 72, borderRadius: 8, overflow: 'hidden', marginBottom: 4 },
  b: { height: 12 },
});
