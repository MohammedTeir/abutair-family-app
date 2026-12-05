import { useRef, useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { normalizePhone, normalizeLoginCode, LOGIN_CODE_RE, type Tokens } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Notice } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useSession } from '@/lib/session';
import { queryClient } from '@/lib/query';

/** Existing account on a new device (DESIGN D41): a one-time code from the user's old device or from the branch rep. */
export default function Code() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const [phone, setPhone] = useState(params.phone ?? '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const phoneRef = useRef<InputRef>(null); const codeRef = useRef<InputRef>(null);
  const submit = async () => {
    setFormError(undefined);
    const p = normalizePhone(phone); const c = normalizeLoginCode(code);
    const e: Record<string, string> = {};
    if (!p) e.phone = 'أدخل رقم جوال صحيحًا، مثل 0591234567';
    if (!LOGIN_CODE_RE.test(c)) e.code = 'الرمز ٨ أحرف وأرقام، مثل ABCD-2345';
    setErrors(e);
    if (e.phone) return phoneRef.current?.focus();
    if (e.code) return codeRef.current?.focus();
    setBusy(true);
    try {
      const r = await api<{ tokens: Tokens }>('/auth/code/login', { body: { phone: p, code: c } });
      await useSession.getState().setTokens(r.tokens);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (err) { const f = fieldErrors(err); if (Object.keys(f).length) { setErrors(f); if (f.code) { setCode(''); codeRef.current?.focus(); } } else setFormError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="دخول" icon="lock" onPress={submit} busy={busy} testID="code-submit" /></>}>
      <Stack.Screen options={{ title: 'الدخول برمز' }} />
      <Text variant="title" accessibilityRole="header">رمز الدخول</Text>
      <Text color="muted">إن كان هاتفك القديم معك: افتح فيه «الحساب» ثم «الدخول من جهاز جديد». وإلا فاطلب الرمز من مندوب فرعك، وسيعطيك إياه في مكالمة على رقمك المسجّل.</Text>
      <Field ref={phoneRef} label="رقم الجوال" value={phone} onChangeText={setPhone} error={errors.phone} placeholder="059xxxxxxx"
        keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" returnKeyType="next" onSubmitEditing={() => codeRef.current?.focus()}
        style={{ writingDirection: 'ltr' }} testID="code-phone" />
      <Field ref={codeRef} label="رمز الدخول" value={code} onChangeText={(v) => setCode(v.toUpperCase().slice(0, 9))} error={errors.code} placeholder="ABCD-2345"
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" autoFocus={!!params.phone} returnKeyType="go" onSubmitEditing={submit}
        style={{ writingDirection: 'ltr', letterSpacing: 3, textAlign: 'center' }} testID="code-input" />
      <Notice icon="lock" text="الرمز يُستخدم مرة واحدة وتنتهي صلاحيته بعد وقت قصير. لا تعطِه لأحد." />
    </Screen>
  );
}
