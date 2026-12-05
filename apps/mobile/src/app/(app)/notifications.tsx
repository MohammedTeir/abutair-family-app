import { useEffect } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppNotification } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { Text } from '@/components/text';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useMe } from '@/hooks/use-me';

/** D35: the inbox. The push on the lock screen is generic; the text is only here. Opening marks everything read. */
export default function Notifications() {
  const { isAdmin } = useMe(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: AppNotification[]; unread: number }>('/notifications') });
  const unread = q.data?.unread ?? 0;
  useEffect(() => {
    if (!unread) return;
    api('/notifications/read', { body: {} }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] })).catch(() => {});
  }, [unread, qc]);
  const open = (n: AppNotification) => {
    if (n.kind === 'aid_request') router.push(isAdmin ? '/admin/aid-requests' : '/(app)/(tabs)/household');
    else if (n.kind === 'campaign') router.push(isAdmin && n.refId ? `/admin/campaign/${n.refId}` : '/(app)/(tabs)/household');
  };
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !q.data?.items.length ? <EmptyState icon="inbox" title="لا إشعارات" body="تظهر هنا مواعيد التوزيع وردود طلباتك ورسائل اللجنة." />
        : q.data.items.map((n) => (
          <ListRow key={n.id} icon={n.kind === 'campaign' ? 'parcel' : n.kind === 'aid_request' ? 'aid' : 'bell'} title={`${n.readAt ? '' : '● '}${n.title}`}
            subtitle={[n.body, relativeTime(n.createdAt)].filter(Boolean).join('\n')} onPress={n.kind === 'notice' ? undefined : () => open(n)}
            label={`${n.readAt ? '' : 'جديد، '}${n.title}، ${n.body}`} />
        ))}
      <Text variant="caption" color="muted">تُحفظ آخر 50 إشعارًا.</Text>
    </Screen>
  );
}
