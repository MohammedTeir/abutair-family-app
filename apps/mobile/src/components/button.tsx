import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from './text';
import { Icon, type IconName } from './icon';
import { useTheme } from '@/hooks/use-theme';
import { MIN_TOUCH, radius, space } from '@/theme';

type Variant = 'primary' | 'secondary' | 'text' | 'destructive';
type Props = { label: string; onPress: () => void; variant?: Variant; icon?: IconName; busy?: boolean; disabled?: boolean; hint?: string; haptic?: boolean; testID?: string; compact?: boolean };

export function Button({ label, onPress, variant = 'primary', icon, busy, disabled, hint, haptic, testID, compact }: Props) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: 'transparent', text: 'transparent', destructive: c.danger }[variant];
  const fg = { primary: c.onPrimary, secondary: c.primary, text: c.primary, destructive: c.surface }[variant];
  const off = disabled || busy;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={() => { if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPress(); }}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        { backgroundColor: bg, borderColor: variant === 'secondary' ? c.primary : 'transparent', opacity: off ? 0.55 : pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={fg} accessibilityLabel="جارٍ التنفيذ" /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Text variant="label" style={{ color: fg }}>{busy ? 'جارٍ التنفيذ…' : label}</Text>
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  base: { minHeight: MIN_TOUCH, borderRadius: radius.input, borderWidth: 1.5, paddingHorizontal: space.lg, justifyContent: 'center' },
  compact: { paddingHorizontal: space.md, minHeight: MIN_TOUCH },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});
