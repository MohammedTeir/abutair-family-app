import { useRef, useState } from 'react';
import { router, Stack } from 'expo-router';
import { normalizePhone } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { api, errorMessage, fieldErrors } from '@/lib/api';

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
    try { await api('/auth/otp/start', { body: { phone: p } }); router.push({ pathname: '/(auth)/verify', params: { phone: p } }); }
    catch (e) { const f = fieldErrors(e); if (f.phone) { setError(f.phone); ref.current?.focus(); } else setFormError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="أرسل رمز التحقق" icon="shield" onPress={submit} busy={busy} testID="phone-submit" /></>}>
      <Stack.Screen options={{ title: 'تسجيل الدخول' }} />
      <Text variant="title" accessibilityRole="header">رقم جوالك</Text>
      <Text color="muted">سنرسل لك رمزًا من ٦ أرقام. لن نشارك رقمك مع أحد.</Text>
      <Field ref={ref} label="رقم الجوال" value={phone} onChangeText={setPhone} error={error} placeholder="059xxxxxxx"
        keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" autoFocus returnKeyType="send" onSubmitEditing={submit}
        style={{ textAlign: 'left', writingDirection: 'ltr' }} testID="phone-input" />
    </Screen>
  );
}
