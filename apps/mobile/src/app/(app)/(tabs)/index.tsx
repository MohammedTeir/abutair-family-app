import { Fragment, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { canPostAnnouncement, type Announcement, type FamilyStats, type MemorialRow, type RequestRow } from '@abutair/shared';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Card, Chip, ChipRow, EmptyState, ErrorState, SkeletonList, Avatar } from '@/components/ui';
import type { IconName } from '@/components/icon';
import { OfflineBanner, useContentWidth } from '@/components/screen';
import { api, errorMessage } from '@/lib/api';
import { ANN } from '@/lib/labels';
import { relativeTime } from '@/lib/format';
import { anniversaryText } from '@/lib/memorial';
import { useMe } from '@/hooks/use-me';
import { usePrefs } from '@/lib/prefs';
import { RemoteImage } from '@/components/remote-image';
import { useTheme } from '@/hooks/use-theme';
import { space, MIN_TOUCH, font } from '@/theme';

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
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api<FamilyStats>('/stats'), staleTime: 600_000 });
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

  // D79: the home page, layout A (owner's choice 2026-12-09) with the family numbers from layout B:
  // a quiet greeting, the family in three numbers, four shortcuts, today's memory, then the announcements.
  const shortcuts: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'tree', label: 'الشجرة', onPress: () => (me?.personId ? router.push(`/tree/${me.personId}`) : router.push('/(app)/(tabs)/family')) },
    { icon: 'household', label: 'أسرتي', onPress: () => router.push('/(app)/(tabs)/household') },
    { icon: 'parcel', label: 'التوزيع', onPress: () => (isAdmin ? router.push('/admin/campaigns') : router.push('/(app)/(tabs)/household')) },
    { icon: 'memorial', label: 'في الذاكرة', onPress: () => router.push('/memorial') },
  ];
  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.md }}>
      {me?.fullName ? <Welcome name={me.fullName} branch={me.branchName} /> : null}
      {stats.data ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`أرقام العائلة: ${stats.data.households} أسرة، ${stats.data.members} فرد، ${stats.data.branches} فرع`} onPress={() => router.push('/(app)/(tabs)/family')}
          style={({ pressed }) => [styles.stats, { backgroundColor: c.primaryContainer, opacity: pressed ? 0.85 : 1 }]}>
          {([[stats.data.households, 'أسرة'], [stats.data.members, 'فرد'], [stats.data.branches, 'فرع']] as const).map(([n, label], i) => (
            <Fragment key={label}>
              {i > 0 ? <View style={[styles.statRule, { backgroundColor: c.onPrimaryContainer + '26' }]} /> : null}
              <View style={styles.stat}>
                <Text variant="title" style={{ color: c.onPrimaryContainer, fontFamily: font.bold }}>{n.toLocaleString('en-US')}</Text>
                <Text variant="caption" style={{ color: c.onPrimaryContainer }}>{label}</Text>
              </View>
            </Fragment>
          ))}
        </Pressable>
      ) : null}
      <View style={styles.shortcuts}>
        {shortcuts.map((sc) => (
          <Pressable key={sc.label} accessibilityRole="button" accessibilityLabel={sc.label} onPress={sc.onPress} style={styles.shortcut}>
            {({ pressed }) => (<>
              <View style={[styles.shortcutIcon, { backgroundColor: pressed ? c.primary : c.primaryContainer }]}><Icon name={sc.icon} size={26} color={pressed ? c.onPrimary : c.onPrimaryContainer} /></View>
              <Text variant="label" numberOfLines={1}>{sc.label}</Text>
            </>)}
          </Pressable>
        ))}
      </View>
      {isAdmin ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Card style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }} onPress={() => router.push('/admin')} label="لوحة الحصر">
            <Icon name="census" color={c.primary} /><Text variant="label">لوحة الحصر</Text>
          </Card>
          {requests.data ? (
            <Card style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }} onPress={() => router.push('/admin/requests')} label={`الطلبات: ${requests.data.length}`}>
              <Icon name="approve" color={requests.data.length ? c.accent : c.primary} /><Text variant="label" style={{ flex: 1 }}>الطلبات</Text>
              {requests.data.length ? <View style={[styles.count, { backgroundColor: c.accent }]}><Text variant="caption" style={{ color: c.surface }}>{requests.data.length}</Text></View> : null}
            </Card>
          ) : null}
        </View>
      ) : null}
      {anniversaries.data?.length ? (
        <Card onPress={() => router.push('/memorial')} label={`في مثل هذا اليوم: ${anniversaries.data.map((r) => r.fullName).join('، ')}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={[styles.memIcon, { backgroundColor: c.bg }]}><Icon name="memorial" color={c.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text variant="label">في مثل هذا اليوم</Text>
            {anniversaries.data.slice(0, 2).map((r) => <Text key={r.id} variant="caption" color="muted" numberOfLines={1}>{r.fullName} · {anniversaryText(r)}</Text>)}
            {anniversaries.data.length > 2 ? <Text variant="caption" color="primary">و{anniversaries.data.length - 2} آخرون</Text> : null}
          </View>
          <Icon name="back" size={18} color={c.muted} />
        </Card>
      ) : null}
      <View style={{ gap: space.sm }}>
        <Text variant="heading" style={{ fontFamily: font.bold }} accessibilityRole="header">إعلانات العائلة</Text>
        <View style={{ marginHorizontal: -space.lg }}><ChipRow>{FILTERS.map((f) => <Chip key={f.label} label={f.label} selected={kind === f.key} onPress={() => setKind(f.key)} />)}</ChipRow></View>
      </View>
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

/** Greeting at the top of the home page (D79): time of day and date in a small line, then the first name. Quiet, no coloured block. */
function Welcome({ name, branch }: { name: string; branch: string | null }) {
  const now = new Date();
  const greeting = now.getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
  let date = '';
  try { date = now.toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch { /* no Intl: the date is left out */ }
  const first = name.split(/\s+/)[0];
  return (
    <View accessible accessibilityLabel={`${greeting} يا ${first}${branch ? `، ${branch}` : ''}`}>
      <Text variant="caption" color="muted" numberOfLines={1}>{[greeting, date, branch].filter(Boolean).join(' · ')}</Text>
      <Text variant="display" numberOfLines={1}>أهلًا يا {first}</Text>
    </View>
  );
}

export function AnnouncementCard({ a }: { a: Announcement }) {
  const { c } = useTheme(); const k = ANN[a.kind]; const dataSaver = usePrefs((p) => p.dataSaver);
  const reacts = a.kind === 'death' ? a.reactions.condolence : a.reactions.congrats;
  const tone = c[k.color];
  return (
    <Card onPress={() => router.push(`/announcement/${a.id}`)} label={`${k.label}: ${a.title}. ${a.authorName ?? ''}، ${a.branchName ?? 'كل العائلة'}، ${relativeTime(a.createdAt)}${a.imageId ? '، فيه صورة' : ''}`}
      style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={[styles.kind, { backgroundColor: tone + '14' }]}><Icon name={k.icon} size={15} color={tone} /><Text variant="caption" style={{ color: tone, fontFamily: font.medium }}>{k.label}</Text></View>
        <Text variant="caption" color="muted">{relativeTime(a.createdAt)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text variant="heading" numberOfLines={3}>{a.title}</Text>
          {a.body ? <Text color="muted" numberOfLines={2}>{a.body}</Text> : null}
        </View>
        {/* D46 + D12: a small preview only when data saver is off; otherwise a word says there is a photo. */}
        {a.imageId && !dataSaver ? <RemoteImage id={a.imageId} label={`صورة الإعلان: ${a.title}`} style={{ width: 72, height: 72, borderRadius: 10 }} /> : null}
      </View>
      {a.imageId && dataSaver ? <Text variant="caption" color="muted">فيه صورة · اضغط للعرض</Text> : null}
      <View style={[styles.cardFoot, { borderTopColor: c.hairline }]}>
        {a.authorName ? <Avatar name={a.authorName} size={22} /> : null}
        <Text variant="caption" color="muted" style={{ flex: 1 }} numberOfLines={1}>{[a.authorName, a.branchName ?? 'كل العائلة'].filter(Boolean).join(' · ')}</Text>
        {reacts ? <Text variant="caption" color="primary" style={{ fontFamily: font.medium }}>{a.kind === 'death' ? `${reacts} تعزية` : `${reacts} تهنئة`}</Text> : null}
      </View>
    </Card>
  );
}
const styles = StyleSheet.create({
  stats: { flexDirection: 'row', borderRadius: 16, paddingVertical: space.md },
  stat: { flex: 1, alignItems: 'center' },
  statRule: { width: 1, alignSelf: 'stretch' },
  shortcuts: { flexDirection: 'row', justifyContent: 'space-between' },
  shortcut: { flex: 1, alignItems: 'center', gap: 6, minHeight: MIN_TOUCH },
  shortcutIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  memIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
  dot: { position: 'absolute', top: 4, end: 2, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  fab: { position: 'absolute', left: space.lg, bottom: space.lg, minHeight: 56, borderRadius: 16, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
});
