// D46: a photo from the API. Sends the session token, caches by id (ids never change), retries once after a token
// refresh, and in data-saver mode (D12) waits for a tap. Documents (noCache) are never written to the phone's cache.
import { useState } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Image } from 'expo-image';
import { Text } from './text';
import { Icon } from './icon';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { usePrefs } from '@/lib/prefs';
import { refresh } from '@/lib/api';
import { mediaUrl } from '@/lib/media';
import { radius, space } from '@/theme';

type Props = { id: string; style?: StyleProp<ImageStyle>; label: string; noCache?: boolean; onPress?: () => void; contentFit?: 'cover' | 'contain'; testID?: string };

export function RemoteImage({ id, style, label, noCache, onPress, contentFit = 'cover', testID }: Props) {
  const { c } = useTheme();
  const token = useSession((s) => s.tokens?.accessToken);
  const dataSaver = usePrefs((s) => s.dataSaver);
  const [asked, setAsked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const box = [styles.box, { backgroundColor: c.skeleton, borderColor: c.hairline }, style as StyleProp<ViewStyle>];

  if (dataSaver && !asked) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`عرض الصورة: ${label}`} onPress={() => setAsked(true)} style={[box, styles.center]} testID={testID ? `${testID}-tap` : undefined}>
        <Icon name="datasaver" size={22} color={c.muted} />
        <Text variant="caption" color="muted">اضغط لعرض الصورة</Text>
      </Pressable>
    );
  }
  if (failed) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="إعادة تحميل الصورة" onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} style={[box, styles.center]}>
        <Icon name="retry" size={20} color={c.muted} />
        <Text variant="caption" color="muted">تعذر تحميل الصورة</Text>
      </Pressable>
    );
  }
  const img = (
    <Image
      key={`${id}:${attempt}`}
      source={{ uri: mediaUrl(id), headers: token ? { authorization: `Bearer ${token}` } : undefined, cacheKey: noCache ? undefined : `media:${id}` }}
      cachePolicy={noCache ? 'none' : 'disk'}
      style={box as StyleProp<ImageStyle>}
      contentFit={contentFit}
      accessibilityLabel={label}
      accessible
      testID={testID}
      transition={150}
      onError={async () => { if (attempt === 0 && (await refresh())) setAttempt(1); else setFailed(true); }}
    />
  );
  return onPress ? <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} onPress={onPress}>{img}</Pressable> : img;
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.xs, minHeight: 120 },
});
