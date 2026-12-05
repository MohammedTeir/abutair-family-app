import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personUpdateSchema, type PersonCard } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { SkeletonList, Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage, fieldErrors } from '@/lib/api';

type Loaded = PersonCard & { detailLevel: string };
export default function EditPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['person', id], queryFn: () => api<Loaded>(`/persons/${id}`) });
  if (q.isLoading || !q.data) return <Screen>{q.isError ? <Text color="danger">⚠ {errorMessage(q.error)}</Text> : <SkeletonList count={2} />}</Screen>;
  return <EditForm id={id} p={q.data} />;
}

/** Form state starts from the loaded record (no effect-driven copying). */
function EditForm({ id, p }: { id: string; p: Loaded }) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(p.fullName); const [birthDate, setBirthDate] = useState(p.birthDate ?? ''); const [vital, setVital] = useState<'alive' | 'deceased' | 'martyr'>(p.vitalStatus); const [deathDate, setDeathDate] = useState(p.deathDate ?? ''); const [nationalId, setNationalId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({}); const [formError, setFormError] = useState<string>(); const [busy, setBusy] = useState(false);
  const submit = async () => {
    const input: Record<string, unknown> = { fullName, birthDate: birthDate || null, vitalStatus: vital, deathDate: vital !== 'alive' ? deathDate || null : null };
    if (nationalId.trim()) input.nationalId = nationalId.trim();
    const r = personUpdateSchema.safeParse(input);
    if (!r.success) { const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e); return; }
    setBusy(true); setErrors({}); setFormError(undefined);
    try { await api(`/admin/persons/${id}`, { method: 'PATCH', body: r.data }); await qc.invalidateQueries(); toast('حُفظت التعديلات'); router.back(); }
    catch (e) { const f = fieldErrors(e); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="حفظ التعديلات" onPress={submit} busy={busy} /></>}>
      <Field label="الاسم الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} />
      <Field label="تاريخ الميلاد" value={birthDate} onChangeText={setBirthDate} error={errors.birthDate} placeholder="2015-01-31" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
      <Choice label="الحالة" value={vital} options={[{ value: 'alive', label: 'على قيد الحياة' }, { value: 'deceased', label: 'متوفى' }, { value: 'martyr', label: 'شهيد' }]} onChange={setVital} />
      {vital !== 'alive' ? <Field label="تاريخ الوفاة" value={deathDate} onChangeText={setDeathDate} error={errors.deathDate} placeholder="2024-01-31" style={{ textAlign: 'left', writingDirection: 'ltr' }} /> : null}
      {vital !== 'alive' && p.vitalStatus === 'alive' && p.gender === 'm' ? <Notice icon="alert" text="تسجيل وفاة الزوج يحوّل زوجاته إلى أرامل تلقائيًا، وأبناءه دون ١٨ إلى أيتام." /> : null}
      <Field label="رقم الهوية (اتركه فارغًا لعدم التغيير)" value={nationalId} onChangeText={setNationalId} error={errors.nationalId} keyboardType="number-pad" maxLength={9} style={{ textAlign: 'left', writingDirection: 'ltr' }} />
    </Screen>
  );
}
