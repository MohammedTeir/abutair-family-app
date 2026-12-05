import { useRef, useState } from 'react';
import { branchSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { useSubmit } from '@/hooks/use-submit';

export default function NewBranch() {
  const [name, setName] = useState(''); const ref = useRef<InputRef>(null);
  const f = useSubmit(branchSchema, { path: '/admin/branches', success: 'أُضيف الفرع', invalidate: [['branches'], ['admin']], onInvalid: () => ref.current?.focus() });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ الفرع" onPress={() => f.submit({ name })} busy={f.busy} /></>}>
      <Field ref={ref} label="اسم الفرع" value={name} onChangeText={setName} error={f.errors.name} autoFocus />
    </Screen>
  );
}
