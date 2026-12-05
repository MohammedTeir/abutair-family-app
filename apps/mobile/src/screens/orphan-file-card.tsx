// D49: the orphan file on the orphan page. Committees only (the screen is never rendered for a branch rep).
// Account number, guardian ID and addresses stay hidden until "إظهار", which the server audits; revealed values live in
// this component's state only (never in the query cache, which is not written to disk for admin data either) and hide after 30 s.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { OrphanFileSecrets, OrphanFileView } from '@abutair/shared';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Badge, Card, ErrorState, SectionTitle, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { ltr } from '@/lib/format';
import { space } from '@/theme';

const HIDDEN = '•••• (مخفي)';

export function OrphanFileCard({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'orphan-file', id], queryFn: () => api<OrphanFileView>(`/admin/orphans/${id}/file`) });
  const [secrets, setSecrets] = useState<OrphanFileSecrets>(); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!secrets) return; const t = setTimeout(() => setSecrets(undefined), 30_000); return () => clearTimeout(t); }, [secrets]);
  const reveal = async () => {
    setBusy(true);
    try { setSecrets(await api<OrphanFileSecrets>(`/admin/orphans/${id}/file/reveal`)); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  const f = q.data;
  const row = (label: string, value: string | null | undefined) => (value ? <Text><Text color="muted">{label}: </Text>{value}</Text> : null);
  const empty = f && !f.payMethod && !f.payInstitution && !f.accountHolder && !f.guardianPhone && !f.guardianPhone2 && !f.hasAccount && !f.hasGuardianNationalId && !f.hasAddress;
  return (
    <>
      <SectionTitle action={<Button compact variant="text" icon="edit" label={empty ? 'إضافة' : 'تعديل'} onPress={() => router.push({ pathname: '/admin/orphan-file', params: { id } })} testID="orphan-file-edit" />}>الصرف والوصي والعنوان</SectionTitle>
      {q.isLoading ? <SkeletonList count={1} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : empty ? (
        <Text color="muted">لا بيانات صرف أو عنوان بعد.</Text>
      ) : (
        <Card style={{ gap: 4 }}>
          {f!.needsReview ? <View style={{ flexDirection: 'row' }}><Badge kind="adminOnly" text="من النظام القديم: تحتاج تأكيد" /></View> : null}
          {row('طريقة الصرف', f!.payMethod === 'bank' ? 'حساب بنكي' : f!.payMethod === 'wallet' ? 'محفظة إلكترونية' : null)}
          {row(f!.payMethod === 'wallet' ? 'المحفظة' : 'البنك', f!.payInstitution)}
          {f!.hasAccount ? row('رقم الحساب', secrets ? ltr(secrets.account) : HIDDEN) : null}
          {row('صاحب الحساب', f!.accountHolder)}
          {row('جوال الوصي', f!.guardianPhone ? ltr(f!.guardianPhone) : null)}
          {row('جوال احتياطي', f!.guardianPhone2 ? ltr(f!.guardianPhone2) : null)}
          {f!.hasGuardianNationalId ? row('هوية الوصي', secrets ? ltr(secrets.guardianNationalId) : HIDDEN) : null}
          {f!.hasAddress ? (
            <View style={{ gap: 2, marginTop: space.xs }}>
              {row('العنوان الحالي', secrets ? secrets.addressCurrent ?? '—' : HIDDEN)}
              {row('العنوان الأصلي', secrets ? secrets.addressOrigin ?? '—' : HIDDEN)}
            </View>
          ) : null}
          {(f!.hasAccount || f!.hasGuardianNationalId || f!.hasAddress) && !secrets ? (
            <Button compact variant="secondary" icon="lock" label="إظهار البيانات المخفية" onPress={reveal} busy={busy} hint="يُسجَّل في سجل التدقيق، وتختفي بعد 30 ثانية" testID="orphan-file-reveal" />
          ) : null}
        </Card>
      )}
    </>
  );
}
