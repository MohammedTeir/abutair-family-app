import { Text as RNText, type TextProps } from 'react-native';
import { type as typeScale, type TypeVariant, type Colors } from '@/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = TextProps & { variant?: TypeVariant; color?: keyof Colors; align?: 'auto' | 'center' };
/** Alignment is 'auto' (natural): it follows the RTL layout on Android, iOS and web alike. Never set physical 'left'/'right'.
 * All text scales with the system font size (Dynamic Type / Android font scale). */
export function Text({ variant = 'body', color = 'text', align = 'auto', style, ...rest }: Props) {
  const { c } = useTheme();
  return <RNText {...rest} style={[typeScale[variant], { color: c[color], textAlign: align === 'center' ? 'center' : 'auto', writingDirection: 'rtl' }, style]} />;
}
