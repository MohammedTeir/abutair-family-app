import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AID_REQUEST_STATUS_LABELS, AID_REQUEST_TYPE_LABELS, type AidRequest } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Card, ErrorState, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useMe } from '@/hooks/use-me';
import { RemoteImage } from '@/components/remote-image';
import { space } from '@/theme';

export default function AidRequestDecide() {
  const { id, status } = useLocalSearchParams<{ id: string; status?: string }>(); const qc = useQueryClient(); const { me } = useMe();
  const q = useQuery({ queryKey: ['admin', 'aid-requests', status ?? 'open'], queryFn: () => api<AidRequest[]>(`/admin/aid-requests?status=${status ?? 'open'}`) });
  const [response, setResponse] = useState(''); const [busy, setBusy] = useState<string>(); const [open, setOpen] = useState<string | null>(null);
  const r = q.data?.find((x) => x.id === id);
  const decide = async (s: 'approved' | 'rejected' | 'done') => {
    setBusy(s);
    try { await api(`/admin/aid-requests/${id}/decide`, { body: { status: s, response: response.trim() || null } }); await qc.invalidateQueries({ queryKey: ['admin'] }); toast('أُرسل الرد إلى رب الأسرة'); router.back(); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(undefined); }
  };
  if (q.isLoading) return <Screen><SkeletonList count={2} /></Screen>;
  if (q.isError || !r) return <Screen><ErrorState message={q.isError ? errorMessage(q.error) : 'الطلب غير موجود'} onRetry={() => q.refetch()} /></Screen>;
  const closed = r.status === 'rejected' || r.status === 'done';
  const canDecide = me?.role === 'high_committee' || me?.role === 'branch_rep';
  return (
    <Screen>
      <Card style={{ gap: space.xs }}>
        <Text variant="heading">{AID_REQUEST_TYPE_LABELS[r.type]}</Text>
        <Text color="muted">أسرة {r.headName ?? '—'} · {r.branchName} · {formatDate(r.createdAt)}</Text>
        <Text>{r.description}</Text>
        <Text variant="caption" color="muted">الحالة: {AID_REQUEST_STATUS_LABELS[r.status]}</Text>
        {r.response ? <Text variant="caption">الرد السابق: {r.response}</Text> : null}
      </Card>
      {r.documents?.length ? (
        <Card style={{ gap: space.sm }}>
          <Text variant="label">الوثائق المرفقة ({r.documents.length})</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {r.documents.map((d, i) => <RemoteImage key={d} id={d} noCache contentFit="contain" label={`الوثيقة ${i + 1}`} style={{ width: 150, height: 200, borderRadius: 8 }} onPress={() => setOpen(d)} />)}
          </View>
          <Text variant="caption" color="muted">اضغط على الوثيقة لتكبيرها. يُسجَّل اطلاعك على الوثائق، ولا تُحفظ على الجهاز.</Text>
        </Card>
      ) : null}
      <Modal visible={!!open} animationType="fade" onRequestClose={() => setOpen(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {open ? <RemoteImage id={open} noCache contentFit="contain" label="الوثيقة مكبّرة" style={{ flex: 1, width: '100%' }} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={() => setOpen(null)} style={{ position: 'absolute', top: 48, start: 16, minWidth: 48, minHeight: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="heading" style={{ color: '#000' }}>✕</Text>
          </Pressable>
        </View>
      </Modal>
      <Button variant="secondary" icon="household" label="عرض الأسرة" onPress={() => router.push(`/household/${r.householdId}`)} />
      {closed || !canDecide ? <Text color="muted">{closed ? 'هذا الطلب مغلق.' : 'لجنة الأيتام تطّلع على الطلبات ولا تبتّ فيها.'}</Text> : (
        <>
          <Field label="الرد على رب الأسرة (اختياري)" value={response} onChangeText={setResponse} multiline maxLength={500} hint="يصله في الإشعارات. اذكر الموعد أو السبب." />
          {r.status === 'pending' ? <Button icon="approve" label="موافقة" onPress={() => decide('approved')} busy={busy === 'approved'} disabled={!!busy} /> : null}
          <Button variant="secondary" icon="parcel" label="تم التنفيذ" onPress={() => decide('done')} busy={busy === 'done'} disabled={!!busy} />
          <Button variant="destructive" icon="reject" label="رفض" onPress={() => decide('rejected')} busy={busy === 'rejected'} disabled={!!busy} />
        </>
      )}
    </Screen>
  );
}
