// Update prompt (DESIGN D45). Shows the download size first: data is expensive for many families.
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './text';
import { Button } from './button';
import { Icon } from './icon';
import { useTheme } from '@/hooks/use-theme';
import { radius, space } from '@/theme';
import { formatSize } from '@/lib/self-update-core';
import { ltr } from '@/lib/format';
import { cancelDownload, dismissUpdate, installUpdate, pauseDownload, resumeDownload, startDownload, useSelfUpdate } from '@/lib/self-update';

export function UpdateBanner() {
  const { phase, offer, progress, error, dismissed } = useSelfUpdate();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  if (!offer || phase === 'idle') return null;
  const forced = offer.forced;
  if (dismissed && !forced && phase === 'available') return null;
  const m = offer.manifest;
  const pct = Math.round(progress * 100);

  const body = (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.hairline, marginBottom: insets.bottom + space.md }]} accessibilityLiveRegion="polite" testID="update-banner">
      <View style={styles.head}>
        <Icon name="datasaver" size={22} color={c.primary} />
        <Text variant="heading" style={{ flex: 1 }}>{forced ? 'تحديث مطلوب' : 'تحديث جديد متوفر'}</Text>
      </View>
      <Text variant="body" color="muted">
        {`الإصدار ${ltr(m.versionName)} · الحجم ${ltr(formatSize(m.size))}`}
      </Text>
      {forced ? <Text variant="caption" color="muted">هذا التحديث فيه إصلاحات مهمة، ولا يمكن استخدام التطبيق قبل تثبيته.</Text> : null}

      {phase === 'downloading' || phase === 'paused' ? (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }} accessibilityLabel="تقدم التحميل">
          <View style={[styles.track, { backgroundColor: c.skeleton }]}>
            <View style={[styles.fill, { backgroundColor: c.primary, width: `${pct}%` }]} />
          </View>
          <Text variant="caption" color="muted">{phase === 'paused' ? `متوقف عند ${ltr(`${pct}%`)}` : `جارٍ التحميل ${ltr(`${pct}%`)}`}</Text>
        </View>
      ) : null}
      {error ? <Text variant="caption" style={{ color: c.danger }}>{error}</Text> : null}

      <View style={styles.actions}>
        {phase === 'available' || phase === 'error' ? (
          <>
            <Button label={phase === 'error' ? 'حاول مرة أخرى' : 'تحميل التحديث'} icon="datasaver" onPress={startDownload} testID="update-download" />
            {!forced ? <Button label="لاحقًا" variant="text" onPress={dismissUpdate} testID="update-later" /> : null}
          </>
        ) : null}
        {phase === 'downloading' ? (
          <>
            <Button label="إيقاف مؤقت" variant="secondary" onPress={pauseDownload} />
            <Button label="إلغاء" variant="text" onPress={cancelDownload} />
          </>
        ) : null}
        {phase === 'paused' ? (
          <>
            <Button label="متابعة التحميل" onPress={resumeDownload} />
            <Button label="إلغاء" variant="text" onPress={cancelDownload} />
          </>
        ) : null}
        {phase === 'ready' ? <Button label="تثبيت الآن" icon="approve" onPress={installUpdate} testID="update-install" /> : null}
      </View>
      {phase === 'ready' ? <Text variant="caption" color="muted">سيُحذف ملف التحديث تلقائيًا بعد التثبيت لتوفير المساحة.</Text> : null}
    </View>
  );

  // A forced update covers the app; otherwise the card floats at the bottom and the app stays usable.
  if (forced) {
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
        <View style={[styles.cover, { backgroundColor: c.overlay }]}>{body}</View>
      </Modal>
    );
  }
  return <View pointerEvents="box-none" style={styles.float}>{body}</View>;
}

const styles = StyleSheet.create({
  float: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.md },
  cover: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: space.md },
  card: { borderRadius: radius.card, borderWidth: 1, padding: space.lg, gap: space.sm, elevation: 6, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden', marginVertical: space.xs },
  fill: { height: 8, borderRadius: radius.pill },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
});
