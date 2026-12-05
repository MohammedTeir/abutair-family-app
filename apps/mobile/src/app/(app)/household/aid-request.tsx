import { useState } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import { AID_REQUEST_TYPES, AID_REQUEST_TYPE_LABELS, aidRequestSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice } from '@/components/ui';
import { useSubmit } from '@/hooks/use-submit';
import { useMe } from '@/hooks/use-me';
import { toast } from '@/components/toast';
import { errorMessage } from '@/lib/api';
import { pickImage, uploadImage } from '@/lib/media';
import { space } from '@/theme';

const MAX_DOCS = 3;

type T = (typeof AID_REQUEST_TYPES)[number];
/** D34: a head of household asks the branch rep for help. */
export default function AidRequest() {
  const { me } = useMe();
  const [type, setType] = useState<T | null>(null); const [text, setText] = useState('');
  // D46: up to three photos of documents (medical report, damage). Sent after the request is created; encrypted on the server.
  const [docs, setDocs] = useState<string[]>([]); const [uploading, setUploading] = useState(false);
  const f = useSubmit(aidRequestSchema, {
    path: '/aid-requests', success: 'أُرسل الطلب إلى مندوب الفرع', invalidate: [['my-aid']],
    onDone: async (res: { id: string }) => {
      if (docs.length) {
        setUploading(true); let failed = 0; let last = '';
        for (const uri of docs) { try { await uploadImage(`/aid-requests/${res.id}/documents`, uri, 'POST'); } catch (e) { failed += 1; last = errorMessage(e); } }
        setUploading(false);
        if (failed) toast(`أُرسل الطلب، لكن لم تُرفع ${failed} من الوثائق: ${last}`, { tone: 'error' });
      }
      router.back();
    },
  });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="إرسال الطلب" onPress={() => f.submit({ type, description: text })} busy={f.busy || uploading} /></>}>
      <Notice icon="lock" text="يصل الطلب إلى مندوب فرعك واللجنة فقط. ستصلك الإجابة في الإشعارات." />
      <Choice label="نوع الطلب" value={type} options={AID_REQUEST_TYPES.map((t) => ({ value: t, label: AID_REQUEST_TYPE_LABELS[t] }))} onChange={setType} error={f.errors.type} />
      <Field label="اشرح ما تحتاجه" value={text} onChangeText={setText} error={f.errors.description} multiline maxLength={1000} hint="جملتان أو ثلاث تكفي." />
      {me?.photos ? (
        <View style={{ gap: space.sm }}>
          <Text variant="label">صور الوثائق (اختياري، حتى {MAX_DOCS})</Text>
          {docs.length ? (
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              {docs.map((u, i) => (
                <View key={u} style={{ gap: space.xs }}>
                  <Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: 8 }} accessibilityLabel={`الوثيقة ${i + 1}`} />
                  <Button variant="text" compact icon="delete" label="إزالة" onPress={() => setDocs((d) => d.filter((x) => x !== u))} />
                </View>
              ))}
            </View>
          ) : null}
          {docs.length < MAX_DOCS ? <Button variant="secondary" compact icon="add" label="إرفاق صورة وثيقة" testID="aid-doc-add" onPress={async () => { const u = await pickImage('aid_doc'); if (u) setDocs((d) => [...d, u].slice(0, MAX_DOCS)); }} /> : null}
          <Notice icon="shield" text="تقرير طبي أو صورة الضرر فقط. تُحفظ مشفّرة، يراها مندوب فرعك واللجنة، ويُسجَّل كل اطلاع عليها، وتُحذف بعد 90 يومًا من إغلاق الطلب." />
        </View>
      ) : null}
    </Screen>
  );
}
