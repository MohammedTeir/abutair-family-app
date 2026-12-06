// D77: archived branches (high committee). Archiving replaces deleting; a branch comes back from here.
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { formatDate } from '@/lib/format';
import { api, errorMessage } from '@/lib/api';

type Archived = { id: string; name: string; archivedAt: string };

export default function ArchivedBranches() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'branches-archived'], queryFn: () => api<Archived[]>('/admin/branches/archived') });
  const restore = (b: Archived) => Alert.alert(`إعادة ${b.name}؟`, 'يعود الفرع إلى القوائم والاختيارات، ويمكن نقل الأسر إليه.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'إعادة', onPress: async () => {
      try { await api(`/admin/branches/${b.id}/restore`, { method: 'POST' }); await qc.invalidateQueries(); toast('أُعيد الفرع'); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    } },
  ]);
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList count={3} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : q.data!.length === 0 ? <EmptyState icon="branch" title="لا فروع مؤرشفة" body="الفرع الفارغ تؤرشفه من زر الخيارات في صفحته." />
        : q.data!.map((b) => <ListRow key={b.id} icon="branch" title={b.name} subtitle={`أُرشف ${formatDate(b.archivedAt)}`} right={<Button compact variant="secondary" label="إعادة" onPress={() => restore(b)} />} />)}
    </Screen>
  );
}
