// D59: the chat background: tatreez diamonds and small olive leaves in the app's own green, barely visible, so the
// conversation reads as the family's and not as another messenger. Decorative only.
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { useTheme } from '@/hooks/use-theme';

export function ChatPattern() {
  const { c, dark } = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="tatreez" patternUnits="userSpaceOnUse" width="56" height="56">
            <Path d="M28 6 L40 18 L28 30 L16 18 Z" fill="none" stroke={c.primary} strokeWidth="1.2" />
            <Path d="M28 13 L33 18 L28 23 L23 18 Z" fill={c.primary} />
            <Path d="M0 40 L6 46 L0 52 M56 40 L50 46 L56 52" fill="none" stroke={c.primary} strokeWidth="1.2" />
            <Path d="M24 44 Q28 38 32 44 Q28 50 24 44 Z" fill={c.primary} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#tatreez)" opacity={dark ? 0.07 : 0.06} />
      </Svg>
    </View>
  );
}
