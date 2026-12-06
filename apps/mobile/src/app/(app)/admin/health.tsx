import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { dueDateFromMonth, personHealthSchema, type PersonHealth } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';
import { formatDate, todayIso } from '@/lib/format';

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
  const [injury, setInjury] = useState(h.warInjury ?? ''); const [pregnant, setPregnant] = useState<'yes' | 'no'>(h.pregnantNow ? 'yes' : 'no');
  // D72: the month is asked, the expected birth date is worked out from it and stored.
  const [month, setMonth] = useState<string>(h.pregnancyMonth ? String(h.pregnancyMonth) : '');
  const [nursing, setNursing] = useState<'yes' | 'no'>(h.nursing ? 'yes' : 'no');
  const [babyBorn, setBabyBorn] = useState(h.nursing ? h.nursingSince ?? '' : '');
  const t = todayIso();
  const keptDue = h.pregnantNow && h.dueDate && h.pregnancyMonth && String(h.pregnancyMonth) === month ? h.dueDate : null;
  const dueDate = female && pregnant === 'yes' && month ? keptDue ?? dueDateFromMonth(Number(month), t) : null;
  const f = useSubmit(personHealthSchema, { path: `/admin/persons/${id}/health`, method: 'PUT', success: 'حُفظت الحالة الصحية', invalidate: [['health'], ['profile'], ['admin']] });
  const v = (s: string) => s.trim() || null;
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ chronicIllness: v(chronic), disability: v(disability), warInjury: v(injury), pregnant: female && pregnant === 'yes', dueDate, nursingSince: female && nursing === 'yes' ? babyBorn.trim() || t : null })} busy={f.busy} /></>}>
      <Notice icon="lock" text="بيانات حساسة: يراها مندوب الفرع واللجنة فقط، ويُسجَّل كل اطلاع عليها. اكتب وصفًا قصيرًا فقط." />
      {h.needsReview ? <Notice icon="alert" text="منقولة من النظام القديم وقد تكون خاطئة. تأكد منها مع الأسرة ثم احفظ." /> : null}
      <Field label="مرض مزمن (اتركه فارغًا إن لم يوجد)" value={chronic} onChangeText={setChronic} error={f.errors.chronicIllness} maxLength={60} placeholder="مثل: سكري" />
      <Field label="إعاقة" value={disability} onChangeText={setDisability} error={f.errors.disability} maxLength={60} placeholder="مثل: حركية" />
      <Field label="إصابة حرب" value={injury} onChangeText={setInjury} error={f.errors.warInjury} maxLength={60} placeholder="مثل: بتر في الساق" />
      {female ? <Choice label="حامل" value={pregnant} options={[{ value: 'no', label: 'لا' }, { value: 'yes', label: 'نعم' }]} onChange={setPregnant} error={f.errors.pregnant} /> : null}
      {female && pregnant === 'yes' ? (
        <>
          <Choice label="في أي شهر؟" value={month} options={['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((m) => ({ value: m, label: m }))} onChange={setMonth} error={f.errors.dueDate} />
          {dueDate ? <Text color="muted">الولادة المتوقعة نحو {formatDate(dueDate)}. بعدها بشهر يتوقف حسابها حاملًا، ويذكّرك التطبيق بتسجيل المولود.</Text> : <Text variant="caption" color="muted">اختياري، لكنه يجعل الحمل يتوقف تلقائيًا بعد الولادة.</Text>}
          {h.pregnancyOverdue ? <Notice icon="alert" text="تجاوز موعد الولادة. سجّل المولود في الأسرة، واختر لا للحمل ونعم للرضاعة." /> : null}
        </>
      ) : null}
      {female ? <Choice label="مرضعة" value={nursing} options={[{ value: 'no', label: 'لا' }, { value: 'yes', label: 'نعم' }]} onChange={setNursing} error={f.errors.nursingSince} /> : null}
      {female && nursing === 'yes' ? <Field label="تاريخ ولادة الطفل (فارغ = اليوم)" value={babyBorn} onChangeText={setBabyBorn} error={f.errors.nursingSince} placeholder={t} style={{ writingDirection: 'ltr' }} hint="تبقى محسوبة مرضعة سنتين من هذا التاريخ ثم تتوقف تلقائيًا" /> : null}
    </Screen>
  );
}
