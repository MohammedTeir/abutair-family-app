import { useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personCreateSchema, type HouseholdDetail } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage, fieldErrors } from '@/lib/api';

type Rel = 'wife' | 'child' | 'other';
export default function NewPerson() {
  const { householdId } = useLocalSearchParams<{ householdId: string }>(); const qc = useQueryClient();
  const h = useQuery({ queryKey: ['household', householdId], queryFn: () => api<HouseholdDetail>(`/households/${householdId}`) }).data;
  const [relation, setRelation] = useState<Rel>('child'); const [houseId, setHouseId] = useState<string | null>(null);
  const [fullName, setFullName] = useState(''); const [gender, setGender] = useState<'m' | 'f'>('m'); const [birthDate, setBirthDate] = useState('');
  const [vital, setVital] = useState<'alive' | 'deceased' | 'martyr'>('alive'); const [deathDate, setDeathDate] = useState(''); const [nationalId, setNationalId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({}); const [formError, setFormError] = useState<string>(); const [busy, setBusy] = useState(false);
  const nameRef = useRef<InputRef>(null); const dateRef = useRef<InputRef>(null); const idRef = useRef<InputRef>(null);
  const house = h?.houses.find((x) => x.id === houseId);
  const submit = async () => {
    const input = {
      fullName, gender: relation === 'wife' ? 'f' : gender, birthDate: birthDate || null,
      fatherId: relation === 'child' && h?.head?.gender === 'm' ? h.head.id : null, motherId: relation === 'child' ? house?.motherId ?? null : null,
      isFamilyMember: relation !== 'wife', vitalStatus: vital, deathDate: vital !== 'alive' ? deathDate || null : null,
      nationalId: nationalId.trim() || null, notes: null, householdId, houseId: relation === 'child' ? houseId : null, relation,
    };
    const r = personCreateSchema.safeParse(input);
    if (!r.success) { const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e); (e.fullName ? nameRef : e.birthDate ? dateRef : idRef).current?.focus(); return; }
    setErrors({}); setFormError(undefined); setBusy(true);
    try {
      const created = await api<{ id: string }>('/admin/persons', { body: r.data });
      if (relation === 'wife' && h?.head) await api('/admin/marriages', { body: { husbandId: h.head.id, wifeId: created.id, createHouse: true } });
      await qc.invalidateQueries({ queryKey: ['household', householdId] }); qc.invalidateQueries({ queryKey: ['admin'] });
      toast('أُضيف الفرد'); router.back();
    } catch (e) { const f = fieldErrors(e); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="حفظ" onPress={submit} busy={busy} /></>}>
      <Choice label="الصلة برب الأسرة" value={relation} options={[{ value: 'child', label: 'ابن / ابنة' }, { value: 'wife', label: 'زوجة (بيت جديد)' }, { value: 'other', label: 'آخر' }]} onChange={setRelation} />
      {relation === 'child' && h && h.houses.length ? <Choice label="البيت (الأم)" value={houseId} options={h.houses.map((x) => ({ value: x.id, label: x.motherName ?? 'بيت' }))} onChange={setHouseId} /> : null}
      <Field ref={nameRef} label="الاسم الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} />
      {relation !== 'wife' ? <Choice label="الجنس" value={gender} options={[{ value: 'm', label: 'ذكر' }, { value: 'f', label: 'أنثى' }]} onChange={setGender} /> : null}
      <Field ref={dateRef} label="تاريخ الميلاد" value={birthDate} onChangeText={setBirthDate} error={errors.birthDate} placeholder="2015-01-31" hint="ضروري لحساب اليتم" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
      <Choice label="الحالة" value={vital} options={[{ value: 'alive', label: 'على قيد الحياة' }, { value: 'deceased', label: 'متوفى' }, { value: 'martyr', label: 'شهيد' }]} onChange={setVital} />
      {vital !== 'alive' ? <Field label="تاريخ الوفاة" value={deathDate} onChangeText={setDeathDate} error={errors.deathDate} placeholder="2024-01-31" style={{ textAlign: 'left', writingDirection: 'ltr' }} /> : null}
      <Field ref={idRef} label="رقم الهوية (اختياري)" value={nationalId} onChangeText={setNationalId} error={errors.nationalId} keyboardType="number-pad" maxLength={9} style={{ textAlign: 'left', writingDirection: 'ltr' }} />
      <Notice text="رقم الهوية يُشفّر ولا يراه إلا لجنة الأيتام واللجنة العليا." />
    </Screen>
  );
}
