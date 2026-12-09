// The audit log (D78): every action in words, filtered by group and by who did it.
import { useDeferredValue, useState } from 'react';
import { View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { AUDIT_GROUPS, auditLabel, type AuditRow } from '@abutair/shared';
import { Chip, ChipRow, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { ActionSheet } from '@/components/chat/action-sheet';
import { Field } from '@/components/field';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

/** The start day for "آخر N أيام" (today counts as one), in UTC like the log's times; worked out when a chip is pressed. */
function sinceFor(days: number | null) { return days ? new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10) : ''; }

export default function Audit() {
  const { c } = useTheme();
  const [group, setGroup] = useState<string | null>(null);
  const [actor, setActor] = useState<{ id: string; name: string } | null>(null);
  const [sel, setSel] = useState<AuditRow | null>(null);
  const [name, setName] = useState(''); const [days, setDays] = useState<number | null>(null); const [since, setSince] = useState('');
  const typed = useDeferredValue(name.trim()); const who = typed.length >= 2 ? typed : '';
  const pickDays = (d: number | null) => { setDays(d); setSince(sinceFor(d)); };
  const qs = (before: string) => new URLSearchParams({ ...(before ? { before } : {}), ...(group ? { group } : {}), ...(actor ? { actorId: actor.id } : {}), ...(who ? { q: who } : {}), ...(since ? { since } : {}) }).toString();
  const q = useInfiniteQuery({ queryKey: ['admin', 'audit', group, actor?.id, who, since], queryFn: ({ pageParam }) => api<AuditRow[]>(`/admin/audit?${qs(pageParam)}`), initialPageParam: '', getNextPageParam: (l) => (l.length === 100 ? l[l.length - 1].createdAt : undefined) });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: c.hairline }}>
        {actor ? null : <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}><Field label="بحث باسم من نفّذ العملية" value={name} onChangeText={setName} returnKeyType="search" /></View>}
        <ChipRow>
          {([[null, 'كل الأوقات'], [1, 'اليوم'], [7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا']] as const).map(([d, label]) => <Chip key={label} label={label} selected={days === d} onPress={() => pickDays(d)} />)}
        </ChipRow>
        <ChipRow>
          {actor ? <Chip label={`${actor.name} ✕`} selected onPress={() => setActor(null)} /> : null}
          <Chip label="الكل" selected={!group} onPress={() => setGroup(null)} />
          {AUDIT_GROUPS.map((g) => <Chip key={g.id} label={g.label} selected={group === g.id} onPress={() => setGroup(g.id)} />)}
        </ChipRow>
      </View>
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <FlashList data={rows} keyExtractor={(r) => r.id} onEndReached={() => q.hasNextPage && q.fetchNextPage()} onRefresh={() => q.refetch()} refreshing={q.isRefetching}
          ListEmptyComponent={<EmptyState icon="audit" title={group || actor || who || since ? 'لا عمليات بهذا الفلتر' : 'السجل فارغ'} />}
          renderItem={({ item }) => <ListRow title={auditLabel(item.action)} subtitle={`${item.actorName} · ${formatDate(item.createdAt)} ${formatTime(item.createdAt)}`}
            onPress={item.actorId && !actor ? () => setSel(item) : undefined} />} />
      )}
      <ActionSheet visible={!!sel} title={sel ? `${auditLabel(sel.action)} · ${sel.actorName}` : undefined} onClose={() => setSel(null)}
        actions={sel ? [{ icon: 'person', label: `عمليات ${sel.actorName} فقط`, onPress: () => setActor({ id: sel.actorId!, name: sel.actorName }) }, { icon: 'close', label: 'إلغاء', onPress: () => {} }] : []} />
    </View>
  );
}
