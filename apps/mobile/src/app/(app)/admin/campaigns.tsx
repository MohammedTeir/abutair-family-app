import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AID_KIND_LABELS, type Campaign } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { Badge, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useMe } from '@/hooks/use-me';

const K = AID_KIND_LABELS as Record<string, string>;
/** D32: aid distributions. */
export default function Campaigns() {
  const { me } = useMe();
  const q = useQuery({ queryKey: ['admin', 'campaigns'], queryFn: () => api<Campaign[]>('/admin/aid/campaigns') });
  const canCreate = me?.role === 'high_committee' || me?.role === 'branch_rep';
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {canCreate ? <Button icon="add" label="حملة توزيع جديدة" onPress={() => router.push('/admin/campaign-new')} /> : null}
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !q.data?.length ? <EmptyState icon="parcel" title="لا حملات بعد" body="أنشئ حملة لكل توزيع: سلال، نقد، ملابس… ثم اختر الأسر وسجّل من استلم." />
        : q.data.map((c) => (
          <ListRow key={c.id} icon="parcel" title={c.title}
            subtitle={`${K[c.kind] ?? c.kind} · ${formatDate(c.date)} · ${c.branchName ?? 'كل الفروع'}\nاستلم ${c.counts.received} من ${c.counts.total}${c.counts.absent ? ` · لم يحضر ${c.counts.absent}` : ''}`}
            badges={c.status === 'closed' ? <Badge kind="adminOnly" text="مغلقة" /> : undefined}
            onPress={() => router.push(`/admin/campaign/${c.id}`)} />
        ))}
    </Screen>
  );
}
