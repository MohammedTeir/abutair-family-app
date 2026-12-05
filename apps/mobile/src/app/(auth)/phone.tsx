import { useRef, useState } from 'react';
import { router, Stack } from 'expo-router';
import { normalizePhone, type Tokens } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Notice } from '@/components/ui';
import { api, ApiError, errorMessage, fieldErrors } from '@/lib/api';
import { useSession } from '@/lib/session';
import { queryClient } from '@/lib/query';

/** New account, no SMS (DESIGN D41): the account waits until the branch rep calls this number and approves. */
export default function Phone() {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<InputRef>(null);
  const submit = async () => {
    setError(undefined); setFormError(undefined);
    const p = normalizePhone(phone);
    if (!p) { setError('أدخل رقم جوال صحيحًا، مثل 0591234567'); ref.current?.focus(); return; }
    setBusy(true);
    try {
      const r = await api<{ tokens: Tokens }>('/auth/register', { body: { phone: p } });
      await useSession.getState().setTokens(r.tokens);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      // The number already has an active account: this is a new device, so it answers the registry questions (D42).
      if (e instanceof ApiError && e.code === 'phone_registered') { router.push({ pathname: '/(auth)/questions', params: { phone: p } }); return; }
      const f = fieldErrors(e); if (f.phone) { setError(f.phone); ref.current?.focus(); } else setFormError(errorMessage(e));
    } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}
      <Button label="متابعة" onPress={submit} busy={busy} testID="phone-submit" /></>}>
      <Stack.Screen options={{ title: 'تسجيل الدخول' }} />
      <Text variant="title" accessibilityRole="header">رقم جوالك</Text>
      <Text color="muted">لا نرسل رسائل نصية. إن كان لك حساب فسنسألك سؤالًا واحدًا من سجل العائلة. وإن كنت جديدًا فاكتب اسمك وفرعك، ويتصل بك مندوب الفرع ليوافق.</Text>
      <Field ref={ref} label="رقم الجوال" value={phone} onChangeText={setPhone} error={error} placeholder="059xxxxxxx"
        keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" autoFocus returnKeyType="next" onSubmitEditing={submit}
        style={{ writingDirection: 'ltr' }} testID="phone-input" />
      <Notice icon="lock" text="لن نشارك رقمك مع أحد خارج إدارة العائلة." />
    </Screen>
  );
}
