// D59, D63: the chat background. Our own motifs, not another messenger's drawings: the tatreez eight-point star and
// diamond, olive leaves, the Gazan arch and small cross stitches, in the app's green, faint enough to read over.
// Decorative only.
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, G, Path, Pattern, Rect } from 'react-native-svg';
import { useTheme } from '@/hooks/use-theme';

const leaf = (x1: number, y1: number, x2: number, y2: number, b = 0.38) => {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1) * b, ny = (x2 - x1) * b;
  return `M${x1} ${y1}Q${mx + nx} ${my + ny} ${x2} ${y2}Q${mx - nx} ${my - ny} ${x1} ${y1}Z`;
};
const star = (cx: number, cy: number, r: number) => {
  // Eight-point tatreez star: two squares, one turned 45 degrees.
  const s = r * 0.72;
  return `M${cx - s} ${cy - s}H${cx + s}V${cy + s}H${cx - s}Z M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
};
const cross = (cx: number, cy: number, r = 2.4) => `M${cx - r} ${cy - r}L${cx + r} ${cy + r}M${cx + r} ${cy - r}L${cx - r} ${cy + r}`;

export function ChatPattern({ color, opacity }: { color?: string; opacity?: number } = {}) {
  const { c, dark } = useTheme();
  const k = color ?? c.primary;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="tatreez" patternUnits="userSpaceOnUse" width="120" height="120">
            <G fill="none" stroke={k} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
              <Path d={star(22, 22, 11)} />
              <Path d="M78 8 L92 22 L78 36 L64 22 Z" />
              <Path d="M78 15 L85 22 L78 29 L71 22 Z" fill={k} />
              {/* olive sprig */}
              <Path d="M18 98 Q30 84 44 78" />
              <Path d={leaf(24, 91, 18, 82)} fill={k} />
              <Path d={leaf(31, 85, 34, 75)} fill={k} />
              <Path d={leaf(38, 81, 46, 88)} fill={k} />
              {/* arch */}
              <Path d="M70 104 V86 a12 12 0 0 1 24 0 V104" />
              <Path d="M76 104 V90 a6 6 0 0 1 12 0 V104" />
              <Path d={star(104, 66, 6)} />
              <Path d={`${cross(52, 50)} ${cross(108, 112)} ${cross(6, 62)} ${cross(56, 112)}`} />
              <Path d="M44 38 l4 4 l-4 4 l-4 -4 Z" fill={k} />
            </G>
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#tatreez)" opacity={opacity ?? (dark ? 0.09 : 0.075)} />
      </Svg>
    </View>
  );
}
