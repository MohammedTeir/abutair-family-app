import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { careSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { useSubmit } from '@/hooks/use-submit';

export default function Care() {
  const p = useLocalSearchParams<{ id: string; name?: string; relation?: string; notes?: string }>();
  const [name, setName] = useState(p.name ?? ''); const [relation, setRelation] = useState(p.relation ?? ''); const [notes, setNotes] = useState(p.notes ?? '');
  const nameRef = useRef<InputRef>(null);
  const f = useSubmit(careSchema, { path: `/admin/orphans/${p.id}/care`, method: 'PUT', success: 'حُفظ المعيل', onInvalid: () => nameRef.current?.focus() });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ providerPersonId: null, providerName: name.trim() || null, providerRelation: relation.trim() || null, notes: notes.trim() || null })} busy={f.busy} /></>}>
      <Field ref={nameRef} label="اسم المعيل" value={name} onChangeText={setName} error={f.errors.providerName} hint="من يعيش معه اليتيم وينفق عليه، من العائلة أو خارجها" />
      <Field label="صلة القرابة" value={relation} onChangeText={setRelation} error={f.errors.providerRelation} placeholder="الأم، الجد، العم…" />
      <Field label="ملاحظات (اختياري)" value={notes} onChangeText={setNotes} multiline error={f.errors.notes} />
    </Screen>
  );
}
