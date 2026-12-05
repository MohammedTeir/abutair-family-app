import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Text } from './text';
import { useTheme } from '@/hooks/use-theme';
import { radius, space, type as t, MIN_TOUCH } from '@/theme';

/** Instance type of a TextInput (has focus/blur). */
export type InputRef = ComponentRef<typeof TextInput>;
type Props = TextInputProps & { label: string; error?: string; hint?: string };
/** Natural text alignment (no textAlign): right in Arabic on every platform; never set physical 'left'/'right'.
 * Label above, error directly under the field that caused it (DESIGN.md forms rule). */
export const Field = forwardRef<InputRef, Props>(function Field({ label, error, hint, style, multiline, ...rest }, ref) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text variant="label" color="text" nativeID={`${label}-label`}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        aria-invalid={!!error}
        placeholderTextColor={c.muted}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        multiline={multiline}
        style={[t.body, styles.input, multiline && styles.multi, { color: c.text, backgroundColor: c.surface, borderColor: error ? c.danger : focused ? c.primary : c.border, writingDirection: 'rtl' }, style]}
        {...rest}
      />
      {error ? <Text variant="caption" color="danger" accessibilityLiveRegion="polite" accessibilityRole="alert">⚠ {error}</Text> : hint ? <Text variant="caption" color="muted">{hint}</Text> : null}
    </View>
  );
});
const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  input: { minHeight: MIN_TOUCH, borderWidth: 1.5, borderRadius: radius.input, paddingHorizontal: space.md, paddingVertical: space.sm },
  multi: { minHeight: 120, textAlignVertical: 'top' },
});
