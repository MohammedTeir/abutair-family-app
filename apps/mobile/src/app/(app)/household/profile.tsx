import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { WAR_DAMAGE, WAR_DAMAGE_LABELS, householdProfileSchema, type HouseholdProfile } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';

type Damage = (typeof WAR_DAMAGE)[number];
export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['profile', id], queryFn: () => api<HouseholdProfile>(`/households/${id}/profile`) });
  if (q.isLoading) return <Screen><SkeletonList count={2} /></Screen>;
  if (q.isError || !q.data) return <Screen><Text color="danger">⚠ {errorMessage(q.error)}</Text></Screen>;
  return <ProfileForm id={id} p={q.data} />;
}

/** D31: contact numbers, origin area (coarse), country if abroad, war damage. */
function ProfileForm({ id, p }: { id: string; p: HouseholdProfile }) {
  const [phone, setPhone] = useState(p.phonePrimary ?? ''); const [phone2, setPhone2] = useState(p.phoneSecondary ?? '');
  const [origin, setOrigin] = useState(p.originArea ?? ''); const [abroad, setAbroad] = useState(p.abroadCountry ?? ''); const [landmark, setLandmark] = useState(p.landmark ?? '');
  const [damage, setDamage] = useState<Damage | null>(p.warDamage);
  const f = useSubmit(householdProfileSchema, { path: `/households/${id}/profile`, method: 'PUT', success: 'حُفظت البيانات', invalidate: [['profile'], ['admin']] });
  const val = (s: string) => s.trim() || null;
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ phonePrimary: val(phone), phoneSecondary: val(phone2), originArea: val(origin), abroadCountry: val(abroad), landmark: val(landmark), warDamage: damage })} busy={f.busy} /></>}>
      <Notice icon="lock" text="تراها أسرتك ومندوب الفرع واللجنة فقط، ولا تظهر لباقي أفراد العائلة." />
      <Field label="رقم الهاتف للتواصل" value={phone} onChangeText={setPhone} error={f.errors.phonePrimary} keyboardType="phone-pad" maxLength={20} style={{ writingDirection: 'ltr' }} placeholder="0599123456" />
      <Field label="رقم بديل (اختياري)" value={phone2} onChangeText={setPhone2} error={f.errors.phoneSecondary} keyboardType="phone-pad" maxLength={20} style={{ writingDirection: 'ltr' }} />
      <Field label="المنطقة الأصلية قبل الحرب (اختياري)" value={origin} onChangeText={setOrigin} error={f.errors.originArea} maxLength={40} placeholder="مثل: بيت حانون" hint="اسم المنطقة فقط، بلا عنوان تفصيلي" />
      <Field label="أقرب معلم للسكن الحالي (اختياري)" value={landmark} onChangeText={setLandmark} error={f.errors.landmark} maxLength={60} placeholder="مثل: قرب مسجد الهدى" hint="معلم عام فقط (مسجد، مدرسة، دوار). بلا رقم بيت أو موقع من الجوال" />
      <Choice label="أضرار البيت" value={damage} options={WAR_DAMAGE.map((d) => ({ value: d, label: WAR_DAMAGE_LABELS[d] }))} onChange={setDamage} error={f.errors.warDamage} />
      <Field label="دولة الاغتراب (للأسر في الخارج)" value={abroad} onChangeText={setAbroad} error={f.errors.abroadCountry} maxLength={40} placeholder="مثل: مصر" />
    </Screen>
  );
}
