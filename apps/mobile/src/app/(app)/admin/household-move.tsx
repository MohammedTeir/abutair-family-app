// D49: the high committee moves a household to another branch (families imported without a branch, or a correction).
// D77: also a selection of households from the branch screen, in one batch, and to a branch made here on the spot.
// Members' accounts and the household's ancestors added without a household follow; the move is audited.
import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { branchSchema, type Branch } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Field } from '@/components/field';
import { ErrorState, Notice, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

const NEW = '__new__';

export default function HouseholdMove() {
  const { id, ids, from } = useLocalSearchParams<{ id?: string; ids?: string; from: string }>();
  const list = ids ? ids.split(',').filter(Boolean) : id ? [id] : [];
  const many = list.length > 1;
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const [to, setTo] = useState<string | null>(null); const [newName, setNewName] = useState('');
  const [err, setErr] = useState<string>(); const [nameErr, setNameErr] = useState<string>(); const [busy, setBusy] = useState(false);
  const options = [...(branches.data ?? []).filter((b) => b.id !== from && !b.isHolding).map((b) => ({ value: b.id, label: `${b.name} (${b.households} أسرة)` })),
    { value: NEW, label: 'فرع جديد: أنشئه الآن وانقل إليه' }];
  const save = async () => {
    if (!to) { setErr('اختر الفرع'); return; }
    if (!list.length) { toast('لم تُحدَّد أسر', { tone: 'error' }); return; }
    let target = to;
    if (to === NEW) {
      const p = branchSchema.safeParse({ name: newName });
      if (!p.success) { setNameErr(p.error.issues[0]?.message ?? 'اكتب اسم الفرع'); return; }
    }
    setBusy(true);
    try {
      if (to === NEW) {
        target = (await api<{ id: string }>('/admin/branches', { body: { name: newName.trim() } })).id;
      }
      if (many) await api('/admin/households/move', { body: { ids: list, branchId: target } });
      else await api(`/admin/households/${list[0]}/branch`, { method: 'PATCH', body: { branchId: target } });
      await qc.invalidateQueries();
      toast(many ? `نُقلت ${list.length} أسرة` : 'نُقلت الأسرة'); router.back();
    } catch (e) {
      // A new branch made just before a failed move stays: it shows in the list on the next try.
      if (to === NEW && target !== NEW) { setTo(target); qc.invalidateQueries({ queryKey: ['branches'] }); }
      toast(errorMessage(e), { tone: 'error' });
    } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button label={many ? `انقل ${list.length} أسرة` : 'انقل الأسرة'} onPress={save} busy={busy} testID="household-move-save" />}>
      <Stack.Screen options={{ title: many ? `نقل ${list.length} أسرة` : 'نقل الأسرة' }} />
      <Notice icon="branch" text={many
        ? 'تنتقل كل الأسر المحددة معًا أو لا ينتقل شيء. ينتقل حساب كل فرد منها إلى الفرع الجديد، ويصبح مندوبه المسؤول عنها. يُسجَّل نقل كل أسرة في سجل التدقيق.'
        : 'ينتقل حساب كل فرد من الأسرة إلى الفرع الجديد، ويصبح مندوبه المسؤول عنها. يُسجَّل النقل في سجل التدقيق.'} />
      {branches.isLoading ? <SkeletonList count={2} /> : branches.isError ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} />
        : <Choice label="الفرع الجديد" value={to} options={options} onChange={(v) => { setTo(v); setErr(undefined); }} error={err} />}
      {to === NEW ? <Field label="اسم الفرع الجديد" value={newName} onChangeText={(t) => { setNewName(t); setNameErr(undefined); }} error={nameErr} autoFocus /> : null}
    </Screen>
  );
}
