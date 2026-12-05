import { useEffect, useRef, useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { Tokens } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useSession } from '@/lib/session';
import { queryClient } from '@/lib/query';
import { toast } from '@/components/toast';

export default function Verify() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const ref = useRef<InputRef>(null);
  useEffect(() => { const t = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000); return () => clearInterval(t); }, []);
  const submit = async (value = code) => {
    setError(undefined); setFormError(undefined);
    if (!/^\d{4,8}$/.test(value)) { setError('أدخل الرمز المكوّن من ٦ أرقام'); ref.current?.focus(); return; }
    setBusy(true);
    try {
      const r = await api<{ tokens: Tokens }>('/auth/otp/verify', { body: { phone, code: value } });
      await useSession.getState().setTokens(r.tokens);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (e) { const f = fieldErrors(e); if (f.code) { setError(f.code); setCode(''); ref.current?.focus(); } else setFormError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const resend = async () => {
    try { await api('/auth/otp/start', { body: { phone } }); setWait(60); toast('أرسلنا رمزًا جديدًا'); } catch (e) { setFormError(errorMessage(e)); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="تأكيد" onPress={() => submit()} busy={busy} testID="verify-submit" /></>}>
      <Stack.Screen options={{ title: 'رمز التحقق' }} />
      <Text variant="title" accessibilityRole="header">أدخل الرمز</Text>
      <Text color="muted">أرسلنا الرمز إلى <Text style={{ writingDirection: 'ltr' }}>{phone}</Text></Text>
      <Field ref={ref} label="رمز التحقق" value={code} onChangeText={(v) => { const d = v.replace(/\D/g, '').slice(0, 6); setCode(d); if (d.length === 6) submit(d); }}
        error={error} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" autoFocus maxLength={6}
        style={{ textAlign: 'center', letterSpacing: 8, writingDirection: 'ltr' }} testID="otp-input" />
      <Button variant="text" label={wait ? `إعادة الإرسال بعد ${wait} ث` : 'أعد إرسال الرمز'} disabled={wait > 0} onPress={resend} />
    </Screen>
  );
}
