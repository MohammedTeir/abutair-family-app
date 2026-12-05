import { useState } from 'react';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, Notice } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatWhen } from '@/lib/format';
import { space } from '@/theme';

/** "Sign in on a new phone" without SMS and without the rep (DESIGN D41): this device makes a short-lived one-time code. */
export default function DeviceCode() {
  const [result, setResult] = useState<{ code: string; expiresAt: string }>();
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();
  const make = async () => {
    setBusy(true); setFormError(undefined);
    try { setResult(await api<{ code: string; expiresAt: string }>('/me/login-code', { body: {} })); }
    catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}
      <Button label={result ? 'رمز جديد' : 'أنشئ رمز دخول'} variant={result ? 'secondary' : 'primary'} icon="lock" onPress={make} busy={busy} testID="device-code-make" /></>}>
      <Text color="muted">على الهاتف الجديد: افتح التطبيق، واختر «لدي حساب، أدخل برمز دخول»، ثم اكتب رقمك وهذا الرمز.</Text>
      {result ? (
        <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
          <Text variant="caption" color="muted">رمز الدخول</Text>
          <Text variant="display" style={{ letterSpacing: 4, writingDirection: 'ltr' }} selectable testID="device-code-value">{result.code}</Text>
          <Text variant="caption" color="muted">صالح لمرة واحدة حتى {formatWhen(result.expiresAt)}</Text>
        </Card>
      ) : null}
      <Notice icon="lock" text="لا تعطِ الرمز لأحد. من يملكه يدخل إلى حسابك. هذا الهاتف يبقى مسجّلًا بعد الدخول من الجديد." />
    </Screen>
  );
}
