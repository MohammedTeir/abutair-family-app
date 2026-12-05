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
 * One-time login code for a member's new device (DESIGN D41). The rep reads the code to the member in a call to the
 * number on the account, never sends it by message to another number. Shown once; only the hash is stored.
 */
export default function LoginCode() {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<U>();
  const [result, setResult] = useState<{ code: string; expiresAt: string }>();
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();
  const users = useQuery({ queryKey: ['login-code-users', q], queryFn: () => api<U[]>(`/admin/login-codes/users?q=${encodeURIComponent(q.trim())}`) });
  const issue = async () => {
    if (!picked) return;
    setBusy(true); setFormError(undefined);
    try { setResult(await api<{ code: string; expiresAt: string }>(`/admin/users/${picked.id}/login-code`, { body: {} })); }
    catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (picked) {
    return (
      <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}
        {!result ? <Button label="أصدر رمز الدخول" icon="lock" onPress={issue} busy={busy} testID="login-code-issue" /> : null}
        <Button variant="text" label={result ? 'تم' : 'رجوع'} onPress={() => { setPicked(undefined); setResult(undefined); }} /></>}>
        <Card style={{ gap: space.xs }}>
          <Text variant="label">{picked.fullName ?? 'بدون اسم'}</Text>
          <Text color="muted">{ltr(picked.phone)}</Text>
        </Card>
        {!result ? (
          <Notice icon="phone" text="قبل الإصدار: اتصل بصاحب الحساب على هذا الرقم وتأكد أنه هو. أمْلِ عليه الرمز في المكالمة، ولا ترسله في رسالة أو إلى رقم آخر." />
        ) : (
          <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
            <Text variant="caption" color="muted">رمز الدخول</Text>
            <Text variant="display" style={{ letterSpacing: 4, writingDirection: 'ltr' }} selectable testID="login-code-value">{result.code}</Text>
            <Text variant="caption" color="muted">صالح لمرة واحدة حتى {formatWhen(result.expiresAt)}</Text>
            <Text variant="caption" color="warning" align="center">لن يظهر الرمز مرة أخرى. إصدار رمز جديد يُلغي هذا الرمز.</Text>
          </Card>
        )}
      </Screen>
    );
  }
  return (
    <Screen>
      <Notice icon="lock" text="لمن غيّر هاتفه أو سجّل الخروج. ابحث عن صاحب الحساب ثم أصدر له رمزًا." />
      <Field label="ابحث بالاسم أو الرقم" value={q} onChangeText={setQ} autoCorrect={false} testID="login-code-search" />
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
