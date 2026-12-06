import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon } from '../icon';
import { useTheme } from '@/hooks/use-theme';

const TRIGGER = 56; const MAX = 84;

/**
 * D62: drag a message sideways to reply (either direction, so it works the same in RTL and LTR).
 * It only starts after a clear horizontal move, so scrolling the list is not disturbed.
 * The long-press menu and the screen-reader action stay as the other ways to reply.
 */
export function SwipeToReply({ children, onReply, enabled = true }: { children: ReactNode; onReply: () => void; enabled?: boolean }) {
  const { c } = useTheme();
  const x = useSharedValue(0);
  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-16, 16],
    failOffsetY: [-12, 12],
    onUpdate: (e) => { 'worklet'; x.value = Math.max(-MAX, Math.min(MAX, e.translationX)); },
    onDeactivate: () => {
      'worklet';
      if (Math.abs(x.value) >= TRIGGER) scheduleOnRN(onReply);
      x.value = withSpring(0, { damping: 18, stiffness: 220 });
    },
  });
  const w = useSharedValue(0);
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // Placed with a transform, which RTL never mirrors: the icon sits on the side the message moved away from.
  const hint = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(x.value), [0, TRIGGER], [0, 1], 'clamp'),
    transform: [{ translateX: (x.value > 0 ? -1 : 1) * Math.max(0, w.value / 2 - 22) }, { scale: interpolate(Math.abs(x.value), [0, TRIGGER], [0.6, 1], 'clamp') }],
  }));
  return (
    <View onLayout={(e) => { w.value = e.nativeEvent.layout.width; }}>
      <View pointerEvents="none" style={styles.hintRow}>
        <Animated.View style={[styles.hint, { backgroundColor: c.primaryContainer }, hint]}><Icon name="reply" size={18} color={c.onPrimaryContainer} /></Animated.View>
      </View>
      <GestureDetector gesture={pan}><Animated.View style={row}>{children}</Animated.View></GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  hintRow: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  hint: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
