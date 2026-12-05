import { useQuery } from '@tanstack/react-query';
import { Screen } from '@/components/screen';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { CHANGE_KIND, STATUS } from '@/lib/labels';
import { relativeTime } from '@/lib/format';
import { useShallow } from 'zustand/react/shallow';
import { useOutbox } from '@/lib/outbox';

export default function MyRequests() {
  const q = useQuery({ queryKey: ['my-requests'], queryFn: () => api<{ id: string; kind: string; status: string; reason: string | null; createdAt: string }[]>('/my-requests') });
  const queued = useOutbox(useShallow((s) => s.items.filter((i) => i.kind === 'change')));
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {queued.map((o) => <ListRow key={o.id} icon="offline" title={CHANGE_KIND[String(o.body.kind)] ?? 'طلب'} subtitle={o.failed ? `⚠ ${o.failed}` : 'بانتظار الاتصال للإرسال'} />)}
      {q.isLoading ? <SkeletonList count={3} /> : q.isError && !q.data ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : q.data!.length === 0 && !queued.length ? <EmptyState icon="audit" title="لا طلبات" body="طلبات التعديل التي ترسلها تظهر هنا مع حالتها." />
        : q.data!.map((r) => <ListRow key={r.id} icon={r.status === 'approved' ? 'approve' : r.status === 'rejected' ? 'reject' : 'calendar'} title={CHANGE_KIND[r.kind] ?? r.kind} subtitle={`${STATUS[r.status]} · ${relativeTime(r.createdAt)}${r.reason ? ` · ${r.reason}` : ''}`} />)}
    </Screen>
  );
}
