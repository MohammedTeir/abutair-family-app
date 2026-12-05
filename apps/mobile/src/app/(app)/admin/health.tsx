import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { personHealthSchema, type PersonHealth } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';

export default function HealthScreen() {
  const { id, gender } = useLocalSearchParams<{ id: string; gender?: string }>();
  const q = useQuery({ queryKey: ['health', id], queryFn: () => api<PersonHealth>(`/persons/${id}/health`) });
  if (q.isLoading) return <Screen><SkeletonList count={2} /></Screen>;
  if (q.isError || !q.data) return <Screen><Text color="danger">⚠ {errorMessage(q.error)}</Text></Screen>;
  return <HealthForm id={id} h={q.data} female={gender === 'f'} />;
}

/** D30: short labels only. Never diagnoses, reports or medicine names. */
function HealthForm({ id, h, female }: { id: string; h: PersonHealth; female: boolean }) {
  const [chronic, setChronic] = useState(h.chronicIllness ?? ''); const [disability, setDisability] = useState(h.disability ?? '');
  const [injury, setInjury] = useState(h.warInjury ?? ''); const [pregnant, setPregnant] = useState<'yes' | 'no'>(h.pregnant ? 'yes' : 'no');
  const f = useSubmit(personHealthSchema, { path: `/admin/persons/${id}/health`, method: 'PUT', success: 'حُفظت الحالة الصحية', invalidate: [['health'], ['profile'], ['admin']] });
  const v = (s: string) => s.trim() || null;
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ chronicIllness: v(chronic), disability: v(disability), warInjury: v(injury), pregnant: female && pregnant === 'yes' })} busy={f.busy} /></>}>
      <Notice icon="lock" text="بيانات حساسة: يراها مندوب الفرع واللجنة فقط، ويُسجَّل كل اطلاع عليها. اكتب وصفًا قصيرًا فقط." />
      {h.needsReview ? <Notice icon="alert" text="منقولة من النظام القديم وقد تكون خاطئة. تأكد منها مع الأسرة ثم احفظ." /> : null}
      <Field label="مرض مزمن (اتركه فارغًا إن لم يوجد)" value={chronic} onChangeText={setChronic} error={f.errors.chronicIllness} maxLength={60} placeholder="مثل: سكري" />
      <Field label="إعاقة" value={disability} onChangeText={setDisability} error={f.errors.disability} maxLength={60} placeholder="مثل: حركية" />
      <Field label="إصابة حرب" value={injury} onChangeText={setInjury} error={f.errors.warInjury} maxLength={60} placeholder="مثل: بتر في الساق" />
      {female ? <Choice label="حامل" value={pregnant} options={[{ value: 'no', label: 'لا' }, { value: 'yes', label: 'نعم' }]} onChange={setPregnant} error={f.errors.pregnant} /> : null}
    </Screen>
  );
}
