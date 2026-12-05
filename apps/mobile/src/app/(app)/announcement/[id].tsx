import { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { Announcement } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Avatar, EmptyState } from '@/components/ui';
import { RemoteImage } from '@/components/remote-image';
import { ImageViewer } from '@/components/image-viewer';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { ANN, CONGRATS_KINDS } from '@/lib/labels';
import { formatDate, formatTime } from '@/lib/format';
import { maybeAskForPush } from '@/lib/push';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { space } from '@/theme';

function findCached(qc: ReturnType<typeof useQueryClient>, id: string): Announcement | undefined {
  for (const [, data] of qc.getQueriesData<InfiniteData<Announcement[]>>({ queryKey: ['announcements'] })) {
    const hit = data?.pages.flat().find((a) => a.id === id); if (hit) return hit;
  }
}

export default function AnnouncementDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const qc = useQueryClient(); const { c } = useTheme(); const { me } = useMe();
  const a = findCached(qc, id); const [viewing, setViewing] = useState(false);
  // Value seen → now is the right moment to offer notifications (asked once, DESIGN rule 4).
  useEffect(() => { const t = setTimeout(() => { maybeAskForPush(); }, 1500); return () => clearTimeout(t); }, []);
  const react = useMutation({
    mutationFn: (kind: 'condolence' | 'congrats') => api<{ myReaction: string | null }>(`/announcements/${id}/react`, { body: { kind } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['announcements'] }),
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  const report = useMutation({
    mutationFn: (reason: string) => api('/reports', { body: { announcementId: id, reason } }),
    onSuccess: () => toast('وصل البلاغ، شكرًا لك', { tone: 'ok' }),
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  const del = useMutation({
    mutationFn: () => api(`/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['announcements'] }); toast('حُذف الإعلان'); router.back(); },
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  const removeImage = useMutation({
    mutationFn: () => api(`/announcements/${id}/image`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['announcements'] }); toast('أُزيلت الصورة'); },
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  if (!a) return <Screen><Stack.Screen options={{ title: 'إعلان' }} /><EmptyState icon="announce" title="الإعلان غير متاح" body="ربما حُذف، أو لم يُحمّل بعد. ارجع وحدّث القائمة." action={{ label: 'رجوع', onPress: () => router.back() }} /></Screen>;
  const k = ANN[a.kind]; const reactionKind = a.kind === 'death' ? 'condolence' : 'congrats';
  const mine = a.myReaction === reactionKind;
  return (
    <Screen>
      <Stack.Screen options={{ title: k.label }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', borderWidth: 1.5, borderColor: c[k.color], borderRadius: 999, paddingHorizontal: space.sm, paddingVertical: 2 }}><Icon name={k.icon} size={18} color={c[k.color]} /><Text variant="label" style={{ color: c[k.color] }}>{k.label}</Text></View>
      <Text variant="title" accessibilityRole="header">{a.title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Avatar name={a.authorName ?? 'أ ط'} size={36} />
        <View style={{ flex: 1 }}>
          <Text variant="label">{a.authorName ?? 'لجنة العائلة'}</Text>
          <Text variant="caption" color="muted">{a.branchName ?? 'كل العائلة'} · {formatDate(a.createdAt)} {formatTime(a.createdAt)}</Text>
        </View>
      </View>
      {a.imageId ? <RemoteImage id={a.imageId} label={`صورة الإعلان: ${a.title}`} style={{ width: '100%', aspectRatio: 4 / 3, marginTop: space.sm, borderRadius: 12 }} onPress={() => setViewing(true)} testID="announcement-image" /> : null}
      {a.imageId && me && (a.authorId === me.id || me.role === 'high_committee') ? (
        <Button variant="text" compact icon="delete" label="إزالة الصورة" busy={removeImage.isPending} onPress={() => Alert.alert('إزالة الصورة؟', 'يبقى نص الإعلان كما هو.', [{ text: 'إلغاء', style: 'cancel' }, { text: 'إزالة', style: 'destructive', onPress: () => removeImage.mutate() }])} />
      ) : null}
      {a.imageId ? <ImageViewer id={viewing ? a.imageId : null} label={`صورة الإعلان: ${a.title}`} onClose={() => setViewing(false)} /> : null}
      {a.body ? <Text style={{ marginTop: space.sm }} selectable>{a.body}</Text> : null}
      {a.kind === 'death' || CONGRATS_KINDS.includes(a.kind) ? (
        <Button variant={mine ? 'primary' : 'secondary'} icon={a.kind === 'death' ? 'deceased' : k.icon} haptic
          label={a.kind === 'death' ? (mine ? `قدّمتَ التعزية (${a.reactions.condolence})` : `قدّم التعزية (${a.reactions.condolence})`) : (mine ? `هنّأتَ (${a.reactions.congrats})` : `قدّم التهنئة (${a.reactions.congrats})`)}
          onPress={() => react.mutate(reactionKind)} busy={react.isPending} />
      ) : null}
      {me && a.authorId !== me.id ? (
        <Button variant="text" icon="report" label="الإبلاغ عن الإعلان" onPress={() => Alert.alert('الإبلاغ عن الإعلان', 'يصل البلاغ إلى اللجنة العليا للمراجعة.', [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'صورة امرأة أو طفل', onPress: () => report.mutate('صورة امرأة أو طفل') },
          { text: 'محتوى غير مناسب', onPress: () => report.mutate('محتوى غير مناسب') },
        ])} busy={report.isPending} />
      ) : null}
      {me && (me.role === 'high_committee') ? (
        <Button variant="text" icon="delete" label="حذف الإعلان" onPress={() => Alert.alert('حذف الإعلان؟', 'سيختفي عن كل أفراد العائلة.', [{ text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => del.mutate() }])} busy={del.isPending} />
      ) : null}
    </Screen>
  );
}
