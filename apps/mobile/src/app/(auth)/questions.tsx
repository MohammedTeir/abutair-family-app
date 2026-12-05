import { useRef, useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { LOGIN_QUESTION_KEYS, LOGIN_QUESTION_LABELS, type LoginQuestionKey, type Tokens } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Notice } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { queryClient } from '@/lib/query';
import { ltr } from '@/lib/format';

/**
 * Existing account on a new device (DESIGN D42): answer questions from the family registry. The same questions for
 * everyone; the server checks the ones it has data for and never says which answer was wrong.
 */
export default function Questions() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const [answers, setAnswers] = useState<Partial<Record<LoginQuestionKey, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const firstRef = useRef<InputRef>(null);
  const submit = async () => {
    setFormError(undefined); setBusy(true);
    try {
      const r = await api<{ tokens: Tokens }>('/auth/questions/login', { body: { phone, answers } });
      await useSession.getState().setTokens(r.tokens);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (e) { setFormError(errorMessage(e)); firstRef.current?.focus(); }
    finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="دخول" onPress={submit} busy={busy} testID="questions-submit" /></>}>
      <Stack.Screen options={{ title: 'تأكيد الهوية' }} />
      <Text variant="title" accessibilityRole="header">أجب لتدخل</Text>
      <Text color="muted">للرقم {ltr(phone)} حساب في التطبيق. أجب عن هذه الأسئلة من سجل العائلة لتدخل من هذا الجهاز.</Text>
      {LOGIN_QUESTION_KEYS.map((k, i) => (
        <Field key={k} ref={i === 0 ? firstRef : undefined} label={LOGIN_QUESTION_LABELS[k]} value={answers[k] ?? ''} onChangeText={(v) => setAnswers((a) => ({ ...a, [k]: v }))}
          keyboardType={k === 'nationalIdLast4' ? 'number-pad' : 'default'} maxLength={k === 'nationalIdLast4' ? 4 : 40} autoCorrect={false} autoComplete="off"
          placeholder={k === 'birthDate' ? '21/3/1985' : undefined} autoFocus={i === 0} testID={`q-${k}`} />
      ))}
      <Notice icon="lock" text="بعد ٣ محاولات خاطئة يتوقف الدخول بالأسئلة ٢٤ ساعة. إن تعذّر عليك، اطلب من مندوب فرعك «السماح بجهاز جديد» ثم أدخل رقمك من جديد." />
    </Screen>
  );
}
