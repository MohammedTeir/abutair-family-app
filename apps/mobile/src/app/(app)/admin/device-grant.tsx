import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ROLE_LABELS, type Role } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Card, EmptyState, ErrorState, ListRow, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatWhen, ltr } from '@/lib/format';
import { space } from '@/theme';

type U = { id: string; fullName: string | null; phone: string; role: Role; branchName: string | null };

/**
 * "Allow a new device" (DESIGN D42): for members who cannot answer the login questions, are locked after 3 wrong tries,
 * or have too little data in the registry. The next sign-in with their number gets in once, within 30 minutes.
 */
export default function DeviceGrant() {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<U>();
  const [done, setDone] = useState<string>();
  const [stopped, setStopped] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();
  const users = useQuery({ queryKey: ['device-grant-users', q], queryFn: () => api<U[]>(`/admin/device-grants/users?q=${encodeURIComponent(q.trim())}`) });
  const grant = async () => {
    if (!picked) return;
    setBusy(true); setFormError(undefined);
    try { setDone((await api<{ expiresAt: string }>(`/admin/users/${picked.id}/device-grant`, { body: {} })).expiresAt); }
    catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  const stop = async () => {
    if (!picked) return;
    if (!confirmStop) { setConfirmStop(true); return; } // second tap confirms
    setBusy(true); setFormError(undefined);
    try { await api(`/admin/users/${picked.id}/stop-access`, { body: {} }); setStopped(true); setConfirmStop(false); }
    catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  const reset = () => { setPicked(undefined); setDone(undefined); setStopped(false); setConfirmStop(false); };
  if (picked) {
    return (
      <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}
        {!done ? <Button label="اسمح بجهاز جديد" icon="approve" onPress={grant} busy={busy} testID="device-grant-issue" /> : null}
        {!done && !stopped ? <Button variant="secondary" icon="block" label={confirmStop ? 'اضغط مرة أخرى للتأكيد' : 'إيقاف الدخول على كل الأجهزة'} onPress={stop} busy={busy} testID="device-grant-stop" /> : null}
        <Button variant="text" label={done || stopped ? 'تم' : 'رجوع'} onPress={reset} /></>}>
        <Card style={{ gap: space.xs }}>
          <Text variant="label">{picked.fullName ?? 'بدون اسم'}</Text>
          <Text color="muted">{ltr(picked.phone)}</Text>
        </Card>
        {stopped ? (
          <Notice icon="lock" text="أُوقف الدخول: خرج الحساب من كل الأجهزة خلال دقائق، وتوقف الدخول بالأسئلة لهذا الرقم. حين تتأكد من صاحب الحساب بمكالمة، اسمح له بجهاز جديد." />
        ) : !done ? (
          <Notice icon="phone" text="اتصل بصاحب الحساب على هذا الرقم وتأكد أنه هو، ثم اسمح. سيدخل مرة واحدة بكتابة رقمه فقط، خلال ٣٠ دقيقة. وإن دخل غيره إلى حسابه فأوقف الدخول أولًا." />
        ) : (
          <Notice icon="approve" text={`تم. اطلب منه الآن أن يفتح التطبيق ويكتب رقمه. صالح لمرة واحدة حتى ${formatWhen(done)}.`} />
        )}
      </Screen>
    );
  }
  return (
    <Screen>
      <Notice icon="lock" text="لمن لم يستطع الدخول بالأسئلة، أو توقفت محاولاته، أو بياناته في السجل ناقصة." />
      <Field label="ابحث بالاسم أو الرقم" value={q} onChangeText={setQ} autoCorrect={false} testID="device-grant-search" />
      {users.isLoading ? <SkeletonList /> : users.isError ? <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} /> : users.data!.length === 0 ? (
        <EmptyState icon="provider" title="لا توجد حسابات مطابقة" body="تظهر هنا الحسابات الفعّالة في فرعك فقط." />
      ) : (
        <View style={{ gap: space.xs }}>
          {users.data!.map((u) => <ListRow key={u.id} icon="provider" title={u.fullName ?? 'بدون اسم'} subtitle={`${ltr(u.phone)} · ${ROLE_LABELS[u.role]}${u.branchName ? ` · ${u.branchName}` : ''}`} onPress={() => setPicked(u)} />)}
        </View>
      )}
    </Screen>
  );
}
