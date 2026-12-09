import { View } from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppNotification } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { EmptyState, ErrorState, ListRow, SectionTitle, SkeletonList } from '@/components/ui';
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
  // D78: one heading per period (not one per day), and the same notice repeated in a period shown once with its count.
  // Days are the phone's local days; the newest copy of a repeated notice is the one shown.
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const section = (iso: string) => { const age = Math.round((startOfDay(today) - startOfDay(new Date(iso))) / 86_400_000); return age <= 0 ? 'اليوم' : age < 7 ? 'هذا الأسبوع' : 'أقدم'; };
  const grouped: { title: string; items: { notification: AppNotification; count: number }[] }[] = [];
  for (const n of q.data?.items ?? []) {
    const title = section(n.createdAt);
    let sec = grouped.find((g) => g.title === title); if (!sec) grouped.push(sec = { title, items: [] });
    const same = sec.items.find((x) => x.notification.kind === n.kind && x.notification.title === n.title && x.notification.body === n.body);
    if (same) same.count += 1; else sec.items.push({ notification: n, count: 1 });
  }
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
          {grouped.map(({ title, items }) => <View key={title}><SectionTitle>{title}</SectionTitle>{items.map(({ notification: n, count }) => <ListRow key={n.id} icon={n.kind === 'campaign' ? 'parcel' : n.kind === 'aid_request' ? 'aid' : 'bell'} title={`${n.readAt ? '' : '● '}${n.title}${count > 1 ? ` (${count})` : ''}`}
            subtitle={[n.body, relativeTime(n.createdAt)].filter(Boolean).join('\n')} onPress={n.kind === 'notice' ? undefined : () => open(n)}
            label={`${n.readAt ? '' : 'جديد، '}${n.title}، ${n.body}`} />)}</View>)}
        </>}
      <Text variant="caption" color="muted">تُحفظ آخر 50 إشعارًا.</Text>
    </Screen>
  );
}
