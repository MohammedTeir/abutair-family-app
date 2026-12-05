import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { notifySchema, type Branch } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { FilterPicker, type HouseholdFilter } from '@/screens/filter-picker';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useMe } from '@/hooks/use-me';

type Who = 'all' | 'branch' | 'filter';
/** D35: a notification to chosen households, unlike a public announcement. Rep: own branch only. */
export default function Notify() {
  const { me } = useMe(); const hc = me?.role === 'high_committee';
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches'), enabled: hc });
  const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [who, setWho] = useState<Who>('branch'); const [branchId, setBranchId] = useState<string>(me?.branchId ?? '');
  const [filter, setFilter] = useState<HouseholdFilter>({});
  const [errors, setErrors] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const send = async () => {
    const audience = who === 'all' ? { kind: 'all' } : who === 'branch' ? { kind: 'branch', branchId: hc ? branchId : me?.branchId } : { kind: 'filter', filter };
    const r = notifySchema.safeParse({ title, body, audience });
    if (!r.success) { const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); if (e.audience) e.audience = 'اختر الفرع'; setErrors(e); return; }
    setBusy(true); setErrors({});
    try { const res = await api<{ users: number }>('/admin/notify', { body: r.data }); toast(res.users ? `أُرسل إلى ${res.users} مستخدم` : 'لا مستخدمين في هذه الفئة بعد'); if (res.users) router.back(); }
    catch (e) { const f = fieldErrors(e); if (Object.keys(f).length) setErrors(f); else toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button label="إرسال الإشعار" onPress={send} busy={busy} />}>
      <Notice icon="bell" text="يصل لمستخدمي التطبيق في الأسر المختارة فقط. شاشة القفل تعرض عبارة إشعار جديد فقط، دون النص." />
      <Field label="العنوان" value={title} onChangeText={setTitle} error={errors.title} maxLength={80} placeholder="مثل: اجتماع أرباب الأسر" />
      <Field label="النص (اختياري)" value={body} onChangeText={setBody} error={errors.body} multiline maxLength={500} />
      <Choice label="إلى من" value={who} onChange={setWho} error={errors.audience}
        options={[...(hc ? [{ value: 'all' as Who, label: 'كل العائلة' }] : []), { value: 'branch', label: hc ? 'فرع محدد' : 'فرعي كله' }, { value: 'filter', label: 'أسر بالتصفية' }]} />
      {who === 'branch' && hc ? <Choice label="الفرع" value={branchId} options={(branches.data ?? []).map((b) => ({ value: b.id, label: b.name }))} onChange={setBranchId} /> : null}
      {who === 'filter' ? <FilterPicker value={filter} onChange={setFilter} branches={hc ? branches.data : undefined} /> : null}
      <Text variant="caption" color="muted">يُسجَّل كل إرسال باسمك في سجل التدقيق.</Text>
    </Screen>
  );
}
