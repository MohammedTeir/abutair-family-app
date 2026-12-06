import { memo } from 'react';
import { SvgXml } from 'react-native-svg';
import { ICONS, type IconName } from './icons-data';
import { useTheme } from '@/hooks/use-theme';
import { isRTL } from '@/lib/rtl';

const MIRRORED: IconName[] = ['back', 'send', 'logout', 'reply'];

/** Hand-drawn icon set (DESIGN.md §4 Icons). Decorative by default: pair with a text label. */
export const Icon = memo(function Icon({ name, size = 24, color, active = false }: { name: IconName; size?: number; color?: string; active?: boolean }) {
  const { c } = useTheme();
  const flip = isRTL() && MIRRORED.includes(name);
  return (
    <SvgXml
      xml={active ? ICONS[name].active : ICONS[name].xml}
      width={size}
      height={size}
      color={color ?? c.text}
      style={flip ? { transform: [{ scaleX: -1 }] } : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
});
export type { IconName };
