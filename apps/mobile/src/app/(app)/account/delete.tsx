import { useState } from 'react';
import { View } from 'react-native';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Field } from '@/components/field';
import { Card } from '@/components/ui';
import { Icon } from '@/components/icon';
import { api, errorMessage } from '@/lib/api';
import { signOutEverywhere } from '@/lib/signout';
import { useTheme } from '@/hooks/use-theme';
import { useOnline } from '@/lib/net';
import { space } from '@/theme';

const CONFIRM = 'احذف';
/** In-app account deletion (App Store 5.1.1(v), Google Play). Explains what is deleted and what the family registry keeps, and why. */
export default function DeleteAccount() {
  const { c } = useTheme(); const online = useOnline();
  const [text, setText] = useState(''); const [error, setError] = useState<string>(); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (text.trim() !== CONFIRM) { setError(`اكتب «${CONFIRM}» للتأكيد`); return; }
    setBusy(true); setError(undefined);
    try { await api('/me', { method: 'DELETE' }); await signOutEverywhere({ callServer: false }); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Screen footer={<>{error ? <Text color="danger" accessibilityRole="alert">⚠ {error}</Text> : null}<Button variant="destructive" label="حذف حسابي نهائيًا" icon="delete" onPress={submit} busy={busy} disabled={!online} /></>}>
      <Text variant="title" accessibilityRole="header">حذف الحساب</Text>
      <Card style={{ gap: space.sm }}>
        <Row icon="delete" color={c.danger} title="ما يُحذف فورًا" body="حسابك ورقم جوالك، وجلسات الدخول، ورسائلك وصورك في المحادثات، وصورتك الشخصية، ووثائق طلبات المساعدة التي أرفقتها، وتفاعلاتك، وطلباتك، وإعدادات الإشعارات." />
        <Row icon="census" color={c.muted} title="ما يبقى في سجل العائلة، ولماذا" body="اسمك وصلتك بأسرتك في سجل حصر العائلة، لأنه سجل للعائلة كلها وليس لحسابك. لحذف بياناتك من السجل تواصل مع مندوب فرعك أو اللجنة العليا." />
        <Row icon="audit" color={c.muted} title="سجل التدقيق" body="تبقى قيود سجل التدقيق (من عدّل ماذا ومتى) لحماية بيانات العائلة، دون رقم جوالك." />
      </Card>
      <Field label={`للتأكيد اكتب «${CONFIRM}»`} value={text} onChangeText={(v) => { setText(v); setError(undefined); }} autoCorrect={false} />
      {!online ? <Text variant="caption" color="muted">حذف الحساب يحتاج اتصالًا بالإنترنت.</Text> : null}
    </Screen>
  );
}
function Row({ icon, color, title, body }: { icon: 'delete' | 'census' | 'audit'; color: string; title: string; body: string }) {
  return <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}><Icon name={icon} color={color} /><View style={{ flex: 1 }}><Text variant="heading">{title}</Text><Text color="muted">{body}</Text></View></View>;
}
