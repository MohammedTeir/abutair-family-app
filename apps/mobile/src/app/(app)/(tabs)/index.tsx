import { useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { canPostAnnouncement, type Announcement, type MemorialRow, type RequestRow } from '@abutair/shared';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Card, Chip, ChipRow, EmptyState, ErrorState, SkeletonList, Avatar } from '@/components/ui';
import { OfflineBanner, useContentWidth } from '@/components/screen';
import { api, errorMessage } from '@/lib/api';
import { ANN } from '@/lib/labels';
import { relativeTime } from '@/lib/format';
import { anniversaryText } from '@/lib/memorial';
import { useMe } from '@/hooks/use-me';
import { usePrefs } from '@/lib/prefs';
import { RemoteImage } from '@/components/remote-image';
import { useTheme } from '@/hooks/use-theme';
import { space, MIN_TOUCH } from '@/theme';

const FILTERS: { key: string | null; label: string }[] = [{ key: null, label: 'الكل' }, { key: 'death', label: 'وفيات' }, { key: 'wedding', label: 'أفراح' }, { key: 'birth', label: 'مواليد' }, { key: 'engagement', label: 'خطوبات' }, { key: 'graduation', label: 'تخرّج وتفوّق' }, { key: 'meeting', label: 'اجتماعات' }, { key: 'alert', label: 'تنبيهات' }];

export default function Home() {
  const { c } = useTheme(); const { me, isAdmin } = useMe(); const nav = useNavigation(); const { maxWidth } = useContentWidth();
  const [kind, setKind] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['announcements', kind],
    queryFn: ({ pageParam }) => api<Announcement[]>(`/announcements?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(pageParam ? { before: pageParam } : {}) })}`),
    initialPageParam: '' as string,
    getNextPageParam: (last) => (last.length === 30 ? last[last.length - 1].createdAt : undefined),
  });
  const requests = useQuery({ queryKey: ['admin', 'requests'], queryFn: () => api<RequestRow[]>('/admin/requests'), enabled: isAdmin && me?.role !== 'orphans_committee' });
  const anniversaries = useQuery({ queryKey: ['memorial', 'today'], queryFn: () => api<MemorialRow[]>('/memorial/today'), staleTime: 3_600_000 });
  const items = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);
  const canPost = !!me && (canPostAnnouncement({ userId: me.id, role: me.role, branchId: me.branchId, personId: me.personId }, me.branchId) || me.role === 'high_committee');
  const inbox = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ unread: number }>('/notifications'), refetchInterval: 120_000 });
  const unread = inbox.data?.unread ?? 0;
  useLayoutEffect(() => {
    nav.setOptions({ headerRight: () => (
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: space.sm }}>
        <Pressable accessibilityRole="button" accessibilityLabel={unread ? `الإشعارات، ${unread} جديد` : 'الإشعارات'} testID="home-inbox" onPress={() => router.push('/notifications')} hitSlop={8} style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="bell" color={c.text} />
          {unread ? <View style={[styles.dot, { backgroundColor: c.accent, borderColor: c.bg }]}><Text variant="caption" style={{ color: c.bg, fontSize: 10, lineHeight: 14 }}>{unread > 9 ? '9+' : unread}</Text></View> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="الحساب والإعدادات" testID="home-avatar" onPress={() => router.push('/account')} hitSlop={8} style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
          <Avatar name={me?.fullName ?? 'أ ط'} size={36} photoId={me?.photoId} />
        </Pressable>
      </View>
    ) });
  }, [nav, me?.fullName, me?.photoId, unread, c]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      {me?.fullName ? <Welcome name={me.fullName} branch={me.branchName} /> : null}
      <View style={{ marginHorizontal: -space.lg }}><ChipRow>{FILTERS.map((f) => <Chip key={f.label} label={f.label} selected={kind === f.key} onPress={() => setKind(f.key)} />)}</ChipRow></View>
      {isAdmin ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Card tone="container" style={{ flex: 1 }} onPress={() => router.push('/admin')} label="لوحة الحصر">
            <Icon name="census" color={c.onPrimaryContainer} /><Text variant="heading" style={{ color: c.onPrimaryContainer }}>لوحة الحصر</Text>
          </Card>
          {requests.data ? (
            <Card tone="container" style={{ flex: 1 }} onPress={() => router.push('/admin/requests')} label={`الطلبات: ${requests.data.length}`}>
              <Icon name="approve" color={c.onPrimaryContainer} /><Text variant="heading" style={{ color: c.onPrimaryContainer }}>الطلبات ({requests.data.length})</Text>
            </Card>
          ) : null}
        </View>
      ) : null}
      {anniversaries.data?.length ? (
        <Card onPress={() => router.push('/memorial')} label={`في مثل هذا اليوم: ${anniversaries.data.map((r) => r.fullName).join('، ')}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="memorial" color={c.primary} /><Text variant="heading">في مثل هذا اليوم</Text></View>
          {anniversaries.data.slice(0, 3).map((r) => <Text key={r.id} color="muted" numberOfLines={2}>{r.fullName} · {anniversaryText(r)}</Text>)}
          {anniversaries.data.length > 3 ? <Text variant="caption" color="primary">و{anniversaries.data.length - 3} آخرون</Text> : null}
        </Card>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <OfflineBanner />
      {q.isLoading ? <View style={{ padding: space.lg }}>{header}<SkeletonList /></View>
        : q.isError && !items.length ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : (
          <FlashList
            data={items}
            keyExtractor={(a) => a.id}
            ListHeaderComponent={header}
            contentContainerStyle={{ padding: space.lg, paddingBottom: 120 }}
            ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
            onRefresh={() => q.refetch()} refreshing={q.isRefetching && !q.isFetchingNextPage}
            onEndReached={() => q.hasNextPage && q.fetchNextPage()}
            ListEmptyComponent={<EmptyState compact icon="announce" title="لا توجد إعلانات بعد" body={kind ? 'لا إعلانات من هذا النوع.' : 'ستظهر هنا إعلانات العائلة عند نشرها.'} />}
            renderItem={({ item }) => <AnnouncementCard a={item} />}
            style={{ width: '100%', maxWidth, alignSelf: 'center' }}
          />
        )}
      {canPost ? (
        <Pressable accessibilityRole="button" accessibilityLabel="إعلان جديد" onPress={() => router.push('/announcement/new')} style={[styles.fab, { backgroundColor: c.primary }]}>
          <Icon name="add" color={c.onPrimary} /><Text variant="label" style={{ color: c.onPrimary }}>إعلان جديد</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Greeting at the top of the home page: time of day, first name, branch and today's date. */
function Welcome({ name, branch }: { name: string; branch: string | null }) {
  const { c: t, dark } = useTheme();
  // Night: the calmer container colour; a bright green block would glare.
  const c = { ...t, primary: dark ? t.primaryContainer : t.primary, onPrimary: dark ? t.onPrimaryContainer : t.onPrimary };
  const now = new Date();
  const greeting = now.getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
  let date = '';
  try { date = now.toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch { /* no Intl: the date is left out */ }
  return (
    <View style={[styles.hero, { backgroundColor: c.primary }]} accessible accessibilityLabel={`${greeting} يا ${name.split(/\s+/)[0]}${branch ? `، ${branch}` : ''}`}>
      <View pointerEvents="none" style={[styles.heroRing, { borderColor: c.onPrimary, width: 180, height: 180, top: -70, left: -50 }]} />
      <View pointerEvents="none" style={[styles.heroRing, { borderColor: c.onPrimary, width: 110, height: 110, bottom: -50, left: 70 }]} />
      <Text variant="label" style={{ color: c.onPrimary, opacity: 0.85 }}>{greeting}</Text>
      <Text variant="title" style={{ color: c.onPrimary }} numberOfLines={1}>أهلًا يا {name.split(/\s+/)[0]}</Text>
      <Text variant="caption" style={{ color: c.onPrimary, opacity: 0.85 }} numberOfLines={1}>{[branch, date].filter(Boolean).join(' · ')}</Text>
    </View>
  );
}

export function AnnouncementCard({ a }: { a: Announcement }) {
  const { c } = useTheme(); const k = ANN[a.kind]; const dataSaver = usePrefs((p) => p.dataSaver);
  const reacts = a.reactions.condolence + a.reactions.congrats;
  return (
    <Card onPress={() => router.push(`/announcement/${a.id}`)} label={`${k.label}: ${a.title}. ${a.authorName ?? ''}، ${a.branchName ?? 'كل العائلة'}، ${relativeTime(a.createdAt)}${a.imageId ? '، فيه صورة' : ''}`}
      style={{ borderStartWidth: 4, borderStartColor: c[k.color] }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <View style={[styles.kind, { borderColor: c[k.color] }]}><Icon name={k.icon} size={16} color={c[k.color]} /><Text variant="caption" style={{ color: c[k.color] }}>{k.label}</Text></View>
          <Text variant="heading" style={{ marginTop: space.sm }} numberOfLines={3}>{a.title}</Text>
          {a.body ? <Text color="muted" numberOfLines={2}>{a.body}</Text> : null}
        </View>
        {/* D46 + D12: a small preview only when data saver is off; otherwise a word says there is a photo. */}
        {a.imageId && !dataSaver ? <RemoteImage id={a.imageId} label={`صورة الإعلان: ${a.title}`} style={{ width: 76, height: 76, borderRadius: 10 }} /> : null}
      </View>
      {a.imageId && dataSaver ? <Text variant="caption" color="muted">فيه صورة · اضغط للعرض</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
        {a.authorName ? <Avatar name={a.authorName} size={24} /> : null}
        <Text variant="caption" color="muted" style={{ flex: 1 }} numberOfLines={1}>
          {[a.authorName, a.branchName ?? 'كل العائلة', relativeTime(a.createdAt), reacts ? (a.kind === 'death' ? `${a.reactions.condolence} تعزية` : `${a.reactions.congrats} تهنئة`) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Card>
  );
}
const styles = StyleSheet.create({
  hero: { borderRadius: 20, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 0, overflow: 'hidden' },
  heroRing: { position: 'absolute', borderWidth: 24, borderRadius: 999, opacity: 0.07 },
  dot: { position: 'absolute', top: 4, end: 2, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  fab: { position: 'absolute', left: space.lg, bottom: space.lg, minHeight: 56, borderRadius: 16, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, alignSelf: 'flex-start' },
});
