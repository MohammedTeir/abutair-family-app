import { useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { householdCreateSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { useSubmit } from '@/hooks/use-submit';

export default function NewHousehold() {
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  const [fullName, setFullName] = useState(''); const [gender, setGender] = useState<'m' | 'f'>('m'); const [birthDate, setBirthDate] = useState('');
  const nameRef = useRef<InputRef>(null); const dateRef = useRef<InputRef>(null);
  const f = useSubmit(householdCreateSchema, { path: '/admin/households', success: 'أُضيفت الأسرة', invalidate: [['branch-households'], ['branches'], ['admin']],
    onDone: (r: { id: string }) => router.replace(`/household/${r.id}`), onInvalid: (k) => (k.includes('birth') ? dateRef : nameRef).current?.focus() });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ الأسرة" onPress={() => f.submit({ branchId, head: { fullName, gender, birthDate: birthDate || null } })} busy={f.busy} /></>}>
      <Text color="muted">أدخل رب الأسرة. تضيف الزوجات والأبناء بعد الحفظ.</Text>
      <Field ref={nameRef} label="اسم رب الأسرة الرباعي" value={fullName} onChangeText={setFullName} error={f.errors['head.fullName']} />
      <Choice label="الجنس" value={gender} options={[{ value: 'm', label: 'ذكر' }, { value: 'f', label: 'أنثى (أرملة ربة أسرة)' }]} onChange={setGender} />
      <Field ref={dateRef} label="تاريخ الميلاد (اختياري)" value={birthDate} onChangeText={setBirthDate} error={f.errors['head.birthDate']} placeholder="1980-01-31" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
    </Screen>
  );
}
