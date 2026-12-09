import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AID_KIND_LABELS, AID_REQUEST_STATUS_LABELS, AID_REQUEST_TYPE_LABELS, RECIPIENT_STATUS_LABELS, type MyAid } from '@abutair/shared';
import { Card } from '@/components/ui';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button } from '@/components/button';
import { api, errorMessage } from '@/lib/api';
import { pickImage, uploadImage } from '@/lib/media';
import { useMe } from '@/hooks/use-me';
import { RemoteImage } from '@/components/remote-image';
import { toast } from '@/components/toast';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const K = AID_KIND_LABELS as Record<string, string>;
/** D32/D34: the household's distributions and (for the head) aid requests. */
export function MyAidCard({ isHead }: { isHead: boolean }) {
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['my-aid'], queryFn: () => api<MyAid>('/my-aid') });
  if (q.isLoading || q.isError || !q.data) return null;
  const { campaigns, requests } = q.data;
  const upcoming = campaigns.filter((x) => x.status === 'pending' && x.campaignStatus === 'open');
  return (
    <Card style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="parcel" color={c.primary} size={20} /><Text variant="label" accessibilityRole="header" style={{ flex: 1 }}>المساعدات</Text>{isHead ? <Button variant="text" compact label="طلب مساعدة" onPress={() => router.push('/household/aid-request')} /> : null}</View>
      {upcoming.map((x) => <Text key={x.id}>موعد: {K[x.kind] ?? x.kind} · {x.title} · {formatDate(x.date)}{x.place ? ` · ${x.place}` : ''}</Text>)}
      {campaigns.filter((x) => !upcoming.includes(x)).slice(0, 5).map((x) => <Text key={x.id} variant="caption" color="muted">{x.title} · {formatDate(x.date)} · {RECIPIENT_STATUS_LABELS[x.status]}</Text>)}
      {!campaigns.length ? <Text color="muted">لا توزيعات مسجلة لأسرتكم بعد.</Text> : null}
      {isHead ? (
        <>
          {requests.slice(0, 5).map((r) => (
            <View key={r.id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.xs }}>
              <Text>{AID_REQUEST_TYPE_LABELS[r.type]} · {AID_REQUEST_STATUS_LABELS[r.status]}</Text>
              {r.response ? <Text variant="caption" color="muted">الرد: {r.response}</Text> : null}
              <AidDocs requestId={r.id} docs={r.documents ?? []} editable={r.status === 'pending'} />
            </View>
          ))}
        </>
      ) : null}
    </Card>
  );
}

const MAX_DOCS = 3;
/** D46: a pending request's document photos; the head can add (up to 3) or remove them until the rep answers. */
function AidDocs({ requestId, docs, editable }: { requestId: string; docs: string[]; editable: boolean }) {
  const { me } = useMe(); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  if (!me?.photos || (!docs.length && !editable)) return null;
  const add = async () => {
    const uri = await pickImage('aid_doc'); if (!uri) return;
    setBusy(true);
    try { await uploadImage(`/aid-requests/${requestId}/documents`, uri, 'POST'); await qc.invalidateQueries({ queryKey: ['my-aid'] }); toast('أُرفقت الوثيقة'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  const remove = (id: string) => Alert.alert('حذف الوثيقة؟', 'لن يراها المندوب بعد الحذف.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => {
      try { await api(`/aid-requests/${requestId}/documents/${id}`, { method: 'DELETE' }); await qc.invalidateQueries({ queryKey: ['my-aid'] }); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    } },
  ]);
  return (
    <View style={{ gap: space.xs }}>
      {docs.length ? (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          {docs.map((d, i) => <RemoteImage key={d} id={d} noCache label={`الوثيقة ${i + 1}`} style={{ width: 56, height: 56, borderRadius: 8 }} onPress={editable ? () => remove(d) : undefined} />)}
        </View>
      ) : null}
      {editable && docs.length < MAX_DOCS ? <Button variant="text" compact icon="add" label={`إرفاق صورة وثيقة (${docs.length}/${MAX_DOCS})`} onPress={add} busy={busy} /> : null}
      {editable && docs.length ? <Text variant="caption" color="muted">اضغط على وثيقة لحذفها.</Text> : null}
    </View>
  );
}
