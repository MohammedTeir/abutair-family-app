import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AID_KINDS, AID_KIND_LABELS, campaignSchema, type Branch } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { api } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';
import { useMe } from '@/hooks/use-me';

type K = (typeof AID_KINDS)[number];
export default function CampaignNew() {
  const { me } = useMe(); const hc = me?.role === 'high_committee';
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches'), enabled: hc });
  const [title, setTitle] = useState(''); const [kind, setKind] = useState<K | null>(null); const [date, setDate] = useState('');
  const [place, setPlace] = useState(''); const [notes, setNotes] = useState('');
  const [branchId, setBranchId] = useState<string>(hc ? 'all' : me?.branchId ?? '');
  const f = useSubmit(campaignSchema, { path: '/admin/aid/campaigns', success: 'أُنشئت الحملة', invalidate: [['admin', 'campaigns']], onDone: (r: { id: string }) => router.replace(`/admin/campaign/${r.id}`) });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="إنشاء الحملة" onPress={() => f.submit({ title, kind, date, place: place.trim() || null, notes: notes.trim() || null, branchId: branchId === 'all' ? null : branchId })} busy={f.busy} /></>}>
      <Field label="عنوان الحملة" value={title} onChangeText={setTitle} error={f.errors.title} maxLength={80} placeholder="مثل: سلال الشتاء" />
      <Choice label="نوع المساعدة" value={kind} options={AID_KINDS.map((k) => ({ value: k, label: AID_KIND_LABELS[k] }))} onChange={setKind} error={f.errors.kind} />
      <Field label="تاريخ التوزيع" value={date} onChangeText={setDate} error={f.errors.date} placeholder="2026-12-20" style={{ writingDirection: 'ltr' }} maxLength={10} />
      <Field label="المكان (اختياري)" value={place} onChangeText={setPlace} error={f.errors.place} maxLength={60} placeholder="مثل: مدرسة الإيواء في دير البلح" />
      {hc ? <Choice label="لمن الحملة" value={branchId} options={[{ value: 'all', label: 'كل الفروع' }, ...(branches.data ?? []).map((b) => ({ value: b.id, label: b.name }))]} onChange={setBranchId} error={f.errors.branchId} />
        : <Text color="muted">الحملة لفرعك: {me?.branchName}</Text>}
      <Field label="ملاحظات للأسر (اختياري)" value={notes} onChangeText={setNotes} error={f.errors.notes} multiline maxLength={500} hint="تصل مع الإشعار، مثل: أحضر الهوية." />
    </Screen>
  );
}
