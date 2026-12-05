import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Text } from '@/components/text';
import { EmptyState, ErrorState, ListRow, SkeletonList, Avatar } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

type Person = { userId: string; fullName: string | null; branchName: string | null };
export default function NewChat() {
  const [q, setQ] = useState(''); const qc = useQueryClient(); const [busy, setBusy] = useState<string>();
  const people = useQuery({ queryKey: ['people', q], queryFn: () => api<Person[]>(`/people?q=${encodeURIComponent(q.trim())}`) });
  const start = async (userId: string) => {
    setBusy(userId);
    try { const r = await api<{ id: string }>('/conversations', { body: { kind: 'direct', userId } }); await qc.invalidateQueries({ queryKey: ['conversations'] }); router.replace(`/chat/${r.id}`); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(undefined); }
  };
  return (
    <Screen padded>
      <Field label="ابحث بالاسم" value={q} onChangeText={setQ} autoFocus returnKeyType="search" />
      <Text variant="caption" color="muted">تظهر فقط أسماء أفراد العائلة الذين لديهم حساب في التطبيق.</Text>
      {people.isLoading ? <SkeletonList count={3} /> : people.isError ? <ErrorState message={errorMessage(people.error)} onRetry={() => people.refetch()} />
        : people.data!.length === 0 ? <EmptyState icon="search" title="لا نتائج" body="جرّب جزءًا آخر من الاسم." />
        : people.data!.map((p) => <ListRow key={p.userId} title={p.fullName ?? 'عضو'} subtitle={busy === p.userId ? 'جارٍ الفتح…' : p.branchName ?? undefined} right={<Avatar name={p.fullName ?? 'ع'} />} onPress={() => start(p.userId)} />)}
    </Screen>
  );
}
