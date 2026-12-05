import { useState } from 'react';
import { AID_REQUEST_TYPES, AID_REQUEST_TYPE_LABELS, aidRequestSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice } from '@/components/ui';
import { useSubmit } from '@/hooks/use-submit';

type T = (typeof AID_REQUEST_TYPES)[number];
/** D34: a head of household asks the branch rep for help. */
export default function AidRequest() {
  const [type, setType] = useState<T | null>(null); const [text, setText] = useState('');
  const f = useSubmit(aidRequestSchema, { path: '/aid-requests', success: 'أُرسل الطلب إلى مندوب الفرع', invalidate: [['my-aid']] });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="إرسال الطلب" onPress={() => f.submit({ type, description: text })} busy={f.busy} /></>}>
      <Notice icon="lock" text="يصل الطلب إلى مندوب فرعك واللجنة فقط. ستصلك الإجابة في الإشعارات." />
      <Choice label="نوع الطلب" value={type} options={AID_REQUEST_TYPES.map((t) => ({ value: t, label: AID_REQUEST_TYPE_LABELS[t] }))} onChange={setType} error={f.errors.type} />
      <Field label="اشرح ما تحتاجه" value={text} onChangeText={setText} error={f.errors.description} multiline maxLength={1000} hint="جملتان أو ثلاث تكفي. لا ترفق تقارير طبية؛ سيتواصل معك المندوب إن لزم." />
    </Screen>
  );
}
