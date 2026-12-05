// Full-screen view of one private photo (D46). Black background, "contain" so documents stay readable,
// a 48 dp close button and the system back gesture. noCache for aid documents (never written to the phone).
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteImage } from './remote-image';
import { Text } from './text';
import { MIN_TOUCH } from '@/theme';

export function ImageViewer({ id, label, noCache, onClose }: { id: string | null; label: string; noCache?: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!id} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.bg}>
        {id ? <RemoteImage id={id} noCache={noCache} contentFit="contain" label={label} style={styles.img} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onClose} hitSlop={8} testID="image-viewer-close"
          style={[styles.close, { top: insets.top + 12 }]}>
          <Text variant="heading" style={{ color: '#111' }}>✕</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#000' },
  img: { flex: 1, width: '100%' },
  close: { position: 'absolute', start: 16, minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
});
