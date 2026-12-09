import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personUpdateSchema, type Achievements, type PersonCard } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { SkeletonList, Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { EDUCATION } from '@/lib/labels';
import { onlySent } from '@/lib/format';

type Loaded = PersonCard & { detailLevel: string; achievements?: Achievements; occupation?: string | null; notes?: string | null };
type Level = 'diploma' | 'bachelor' | 'master' | 'phd' | 'none';
export default function EditPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['person', id], queryFn: () => api<Loaded>(`/persons/${id}`) });
  if (q.isLoading || !q.data) return <Screen>{q.isError ? <Text color="danger">⚠ {errorMessage(q.error)}</Text> : <SkeletonList count={2} />}</Screen>;
  return <EditForm id={id} p={q.data} />;
}

/** Form state starts from the loaded record (no effect-driven copying). */
function EditForm({ id, p }: { id: string; p: Loaded }) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(p.fullName); const [birthDate, setBirthDate] = useState(p.birthDate ?? ''); const [vital, setVital] = useState<'alive' | 'deceased' | 'martyr'>(p.vitalStatus); const [deathDate, setDeathDate] = useState(p.deathDate ?? ''); const [nationalId, setNationalId] = useState(''); const [occupation, setOccupation] = useState(p.occupation ?? '');
  const [family, setFamily] = useState<'yes' | 'no'>(p.isFamilyMember ? 'yes' : 'no');
  const [gender, setGender] = useState<'m' | 'f'>(p.gender);
  const [notes, setNotes] = useState(p.notes ?? '');
  const a0 = p.achievements;
  const [level, setLevel] = useState<Level>(a0?.educationLevel ?? 'none'); const [major, setMajor] = useState(a0?.major ?? ''); const [hafiz, setHafiz] = useState<'yes' | 'no'>(a0?.quranHafiz ? 'yes' : 'no');
  const [tYear, setTYear] = useState(a0?.tawjihiYear ? String(a0.tawjihiYear) : ''); const [tAvg, setTAvg] = useState(a0?.tawjihiAvg != null ? String(a0.tawjihiAvg) : '');
  const [errors, setErrors] = useState<Record<string, string>>({}); const [formError, setFormError] = useState<string>(); const [busy, setBusy] = useState(false);
  const submit = async () => {
    const input: Record<string, unknown> = { fullName, ...(gender !== p.gender ? { gender } : {}), birthDate: birthDate || null, vitalStatus: vital, deathDate: vital !== 'alive' ? deathDate || null : null, occupation: occupation.trim() || null, isFamilyMember: family === 'yes', notes: notes.trim() || null };
    if (nationalId.trim()) input.nationalId = nationalId.trim();
    Object.assign(input, { educationLevel: level === 'none' ? null : level, major: level === 'none' ? null : major.trim() || null, quranHafiz: hafiz === 'yes',
      tawjihiYear: tYear ? Number(tYear) : null, tawjihiAvg: tYear && tAvg ? Number(tAvg.replace(',', '.')) : null });
    if (tYear && !/^\d{4}$/.test(tYear)) { setErrors({ tawjihiYear: 'اكتب السنة بأربعة أرقام، مثل 2025' }); return; }
    if (tAvg && Number.isNaN(Number(tAvg.replace(',', '.')))) { setErrors({ tawjihiAvg: 'اكتب المعدل أرقامًا، مثل 97.4' }); return; }
    const r = personUpdateSchema.safeParse(input);
    if (!r.success) { const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e); return; }
    setBusy(true); setErrors({}); setFormError(undefined);
    try { await api(`/admin/persons/${id}`, { method: 'PATCH', body: onlySent(r.data, input) }); await qc.invalidateQueries(); toast('حُفظت التعديلات'); router.back(); }
    catch (e) { const f = fieldErrors(e); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="حفظ التعديلات" onPress={submit} busy={busy} /></>}>
      <Field label="الاسم الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} />
      <Field label="تاريخ الميلاد" value={birthDate} onChangeText={setBirthDate} error={errors.birthDate} placeholder="2015-01-31" style={{ writingDirection: 'ltr' }} />
      {/* D82: some old files saved a widow's family as a man's. Correcting it moves the children's link from father to mother. */}
      <Choice label="الجنس" value={gender} options={[{ value: 'm', label: 'ذكر' }, { value: 'f', label: 'أنثى' }]} onChange={setGender} error={errors.gender} />
      {gender !== p.gender ? <Notice icon="alert" text={gender === 'f' ? 'تصحيح الجنس: يصبح أبناؤه المسجلون أبناءها هي كأم. بعد الحفظ، إن كانت أرملة فأضف زوجها المتوفى من قائمة صفحتها. يُسجَّل التصحيح في التدقيق.' : 'تصحيح الجنس: يصبح أبناؤها المسجلون أبناءه هو كأب. يُسجَّل التصحيح في التدقيق.'} /> : null}
      <Choice label="من عائلة أبو طير بالنسب؟" value={family} options={[{ value: 'yes', label: 'من العائلة' }, { value: 'no', label: 'من خارج العائلة' }]} onChange={setFamily} />
      <Choice label="الحالة" value={vital} options={[{ value: 'alive', label: 'على قيد الحياة' }, { value: 'deceased', label: 'متوفى' }, { value: 'martyr', label: 'شهيد' }]} onChange={setVital} />
      {vital !== 'alive' ? <Field label="تاريخ الوفاة" value={deathDate} onChangeText={setDeathDate} error={errors.deathDate} placeholder="2024-01-31" style={{ writingDirection: 'ltr' }} /> : null}
      {vital !== 'alive' && p.vitalStatus === 'alive' && p.gender === 'm' ? <Notice icon="alert" text="تسجيل وفاة الزوج يحوّل زوجاته إلى أرامل تلقائيًا، وأبناءه دون 18 إلى أيتام." /> : null}
      <Choice label="حافظ للقرآن الكريم" value={hafiz} options={[{ value: 'no', label: 'لا' }, { value: 'yes', label: 'نعم' }]} onChange={setHafiz} />
      <Choice label="الشهادة الجامعية" value={level} options={[{ value: 'none', label: 'لا يوجد' }, ...(Object.keys(EDUCATION) as Level[]).map((l) => ({ value: l, label: EDUCATION[l] }))]} onChange={setLevel} error={errors.educationLevel} />
      {level !== 'none' ? <Field label="التخصص" value={major} onChangeText={setMajor} error={errors.major} maxLength={80} /> : null}
      <Field label="المهنة (اختياري)" value={occupation} onChangeText={setOccupation} error={errors.occupation} maxLength={60} placeholder="مثل: معلم، عامل، طالب" />
      <Field label="سنة التوجيهي" value={tYear} onChangeText={setTYear} error={errors.tawjihiYear} keyboardType="number-pad" maxLength={4} style={{ writingDirection: 'ltr' }} />
      {tYear ? <Field label="معدل التوجيهي" value={tAvg} onChangeText={setTAvg} error={errors.tawjihiAvg} keyboardType="decimal-pad" maxLength={5} style={{ writingDirection: 'ltr' }} /> : null}
      <Field label="ملاحظات (يراها المندوب واللجنة فقط)" value={notes} onChangeText={setNotes} error={errors.notes} maxLength={1000} multiline />
      <Field label="رقم الهوية (اتركه فارغًا لعدم التغيير)" value={nationalId} onChangeText={setNationalId} error={errors.nationalId} keyboardType="number-pad" maxLength={9} style={{ writingDirection: 'ltr' }} />
    </Screen>
  );
}
