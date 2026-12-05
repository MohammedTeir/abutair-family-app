import { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { LoginQuestionKey, Tokens } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { DateField } from '@/components/date-field';
import { Button } from '@/components/button';
import { ErrorState, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { queryClient } from '@/lib/query';
import { ltr } from '@/lib/format';

/**
 * Existing account on a new device (DESIGN D43): ONE question from the family registry, drawn by the server and kept
 * until a successful login, so opening the screen again shows the same question.
 */
export default function Questions() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const q = useQuery({ queryKey: ['login-question', phone], queryFn: () => api<{ key: LoginQuestionKey; label: string }>('/auth/questions/next', { body: { phone } }), staleTime: Infinity, retry: 1 });
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(undefined); setFormError(undefined);
    if (!answer.trim()) { setError(q.data?.key === 'birthDate' ? 'اختر اليوم والشهر والسنة' : 'اكتب الإجابة'); return; }
    setBusy(true);
    try {
      const r = await api<{ tokens: Tokens }>('/auth/questions/login', { body: { phone, answer } });
      await useSession.getState().setTokens(r.tokens);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const key = q.data?.key;
  return (
    <Screen footer={q.data ? <>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="دخول" onPress={submit} busy={busy} testID="questions-submit" /></> : undefined}>
      <Stack.Screen options={{ title: 'تأكيد الهوية' }} />
      <Text variant="title" accessibilityRole="header">سؤال واحد للدخول</Text>
      <Text color="muted">للرقم {ltr(phone)} حساب في التطبيق. أجب عن هذا السؤال من سجل العائلة لتدخل من هذا الجهاز.</Text>
      {q.isLoading ? <SkeletonList count={1} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : key === 'birthDate' ? (
        <DateField label={q.data!.label} value={answer} onChange={setAnswer} error={error} testID="q-date" />
      ) : (
        <Field label={q.data!.label} value={answer} onChangeText={setAnswer} error={error} autoFocus autoCorrect={false} autoComplete="off" returnKeyType="go" onSubmitEditing={submit}
          keyboardType={key === 'nationalIdLast4' ? 'number-pad' : 'default'} maxLength={key === 'nationalIdLast4' ? 4 : 40}
          style={key === 'nationalIdLast4' ? { writingDirection: 'ltr', letterSpacing: 6, textAlign: 'center' } : undefined} testID="q-answer" />
      )}
      <Notice icon="lock" text="بعد 3 إجابات خاطئة يتوقف الدخول بالسؤال 24 ساعة. إن تعذّر عليك، اطلب من مندوب فرعك «السماح بجهاز جديد» ثم أدخل رقمك من جديد." />
    </Screen>
  );
}
