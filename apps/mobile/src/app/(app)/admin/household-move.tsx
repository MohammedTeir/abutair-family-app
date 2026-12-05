// D49: the high committee moves a household to another branch (families imported without a branch, or a correction).
// Members' accounts and the household's ancestors added without a household follow; the move is audited.
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Branch } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { ErrorState, Notice, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

export default function HouseholdMove() {
  const { id, from } = useLocalSearchParams<{ id: string; from: string }>();
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const [to, setTo] = useState<string | null>(null); const [err, setErr] = useState<string>(); const [busy, setBusy] = useState(false);
  const options = (branches.data ?? []).filter((b) => b.id !== from && !b.isHolding).map((b) => ({ value: b.id, label: b.name }));
  const save = async () => {
    if (!to) { setErr('اختر الفرع'); return; }
    setBusy(true);
    try { await api(`/admin/households/${id}/branch`, { method: 'PATCH', body: { branchId: to } }); await qc.invalidateQueries(); toast('نُقلت الأسرة'); router.back(); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button label="انقل الأسرة" onPress={save} busy={busy} testID="household-move-save" />}>
      <Notice icon="branch" text="ينتقل حساب كل فرد من الأسرة إلى الفرع الجديد، ويصبح مندوبه المسؤول عنها. يُسجَّل النقل في سجل التدقيق." />
      {branches.isLoading ? <SkeletonList count={2} /> : branches.isError ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} />
        : <Choice label="الفرع الجديد" value={to} options={options} onChange={(v) => { setTo(v); setErr(undefined); }} error={err} />}
    </Screen>
  );
}
