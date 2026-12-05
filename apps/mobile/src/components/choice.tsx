import { View } from 'react-native';
import { Chip } from './ui';
import { Text } from './text';
import { space } from '@/theme';
export function Choice<T extends string>({ label, value, options, onChange, error }: { label: string; value: T | null | undefined; options: { value: T; label: string }[]; onChange: (v: T) => void; error?: string }) {
  return (
    <View style={{ gap: space.xs }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text variant="label">{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{options.map((o) => <Chip key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(o.value)} />)}</View>
      {error ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {error}</Text> : null}
    </View>
  );
}
