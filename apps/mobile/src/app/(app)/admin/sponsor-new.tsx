import { useRef, useState } from 'react';
import { sponsorSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { useSubmit } from '@/hooks/use-submit';

export default function NewSponsor() {
  const [kind, setKind] = useState<'person' | 'org'>('person'); const [name, setName] = useState(''); const [contact, setContact] = useState(''); const [notes, setNotes] = useState('');
  const nameRef = useRef<InputRef>(null);
  const f = useSubmit(sponsorSchema, { path: '/admin/sponsors', success: 'أُضيف الكافل', onInvalid: () => nameRef.current?.focus() });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ kind, name, contact: contact.trim() || null, notes: notes.trim() || null })} busy={f.busy} /></>}>
      <Choice label="النوع" value={kind} options={[{ value: 'person', label: 'فرد' }, { value: 'org', label: 'جهة / مؤسسة' }]} onChange={setKind} />
      <Field ref={nameRef} label="الاسم" value={name} onChangeText={setName} error={f.errors.name} />
      <Field label="وسيلة التواصل (اختياري)" value={contact} onChangeText={setContact} error={f.errors.contact} />
      <Field label="ملاحظات (اختياري)" value={notes} onChangeText={setNotes} multiline />
    </Screen>
  );
}
