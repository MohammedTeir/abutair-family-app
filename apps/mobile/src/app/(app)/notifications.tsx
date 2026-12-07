import { View } from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppNotification } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useMe } from '@/hooks/use-me';

/** D35: the inbox. The push on the lock screen is generic; the text is only here. */
export default function Notifications() {
  const { isAdmin } = useMe(); const qc = useQueryClient();
  const [today] = useState(() => new Date());
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: AppNotification[]; unread: number }>('/notifications') });
  const unread = q.data?.unread ?? 0;
  const markAllRead = () => api('/notifications/read', { body: {} }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] })).catch(() => {});
  const grouped = (q.data?.items ?? []).reduce<Record<string, { notification: AppNotification; count: number }[]>>((out, n) => {
    const key = `${n.kind}|${n.title}|${n.body}`; const bucket = n.createdAt.slice(0, 10); const list = out[bucket] ?? (out[bucket] = []);
    const existing = list.find((x) => `${x.notification.kind}|${x.notification.title}|${x.notification.body}` === key);
    if (existing) existing.count += 1; else list.push({ notification: n, count: 1 }); return out;
  }, {});
  const section = (date: string) => { const age = Math.floor((today.getTime() - new Date(`${date}T00:00:00`).getTime()) / 86_400_000); return age === 0 ? 'اليوم' : age < 7 ? 'هذا الأسبوع' : 'أقدم'; };
  const open = (n: AppNotification) => {
    if (n.kind === 'aid_request') router.push(isAdmin ? '/admin/aid-requests' : '/(app)/(tabs)/household');
    else if (n.kind === 'campaign') router.push(isAdmin && n.refId ? `/admin/campaign/${n.refId}` : '/(app)/(tabs)/household');
  };
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !q.data?.items.length ? <EmptyState icon="inbox" title="لا إشعارات" body="تظهر هنا مواعيد التوزيع وردود طلباتك ورسائل اللجنة." />
        : <>
          {unread ? <Button compact variant="secondary" label={`تعليم الكل كمقروء (${unread})`} icon="check" onPress={markAllRead} /> : null}
          {Object.entries(grouped).map(([date, items]) => <View key={date}><Text variant="heading">{section(date)}</Text>{items.map(({ notification: n, count }) => <ListRow key={`${date}-${n.id}`} icon={n.kind === 'campaign' ? 'parcel' : n.kind === 'aid_request' ? 'aid' : 'bell'} title={`${n.readAt ? '' : '● '}${n.title}${count > 1 ? ` (${count})` : ''}`}
            subtitle={[n.body, relativeTime(n.createdAt)].filter(Boolean).join('\n')} onPress={n.kind === 'notice' ? undefined : () => open(n)}
            label={`${n.readAt ? '' : 'جديد، '}${n.title}، ${n.body}`} />)}</View>)}
        </>}
      <Text variant="caption" color="muted">تُحفظ آخر 50 إشعارًا.</Text>
    </Screen>
  );
}
