import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { MemorialRow } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Avatar, Card, Chip, ChipRow, EmptyState, ErrorState, ListRow, SectionTitle, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { anniversaryText } from '@/lib/memorial';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

type Page = { items: MemorialRow[]; nextOffset: number | null };
const KINDS: { key: '' | 'martyr' | 'deceased'; label: string }[] = [{ key: '', label: 'الكل' }, { key: 'martyr', label: 'الشهداء' }, { key: 'deceased', label: 'المتوفون' }];
const word = (r: MemorialRow) => (r.vitalStatus === 'martyr' ? 'شهيد' : 'متوفى');

/** D22: "في الذاكرة" — the family's deceased and martyrs, with today's anniversaries on top. */
export default function Memorial() {
  const { c } = useTheme();
  const [kind, setKind] = useState<'' | 'martyr' | 'deceased'>(''); const [q, setQ] = useState('');
  const term = q.trim().length >= 2 ? q.trim() : '';
  const today = useQuery({ queryKey: ['memorial', 'today'], queryFn: () => api<MemorialRow[]>('/memorial/today') });
  const list = useInfiniteQuery({
    queryKey: ['memorial', kind, term],
    queryFn: ({ pageParam }) => api<Page>(`/memorial?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(term ? { q: term } : {}), offset: String(pageParam) })}`),
    initialPageParam: 0, getNextPageParam: (last) => last.nextOffset ?? undefined,
  });
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  return (
    <Screen onRefresh={() => { today.refetch(); list.refetch(); }} refreshing={list.isRefetching}>
      <Stack.Screen options={{ title: 'في الذاكرة' }} />
      <Text color="muted">رحمهم الله جميعًا. هنا من رحل من العائلة، كما سجّلهم مندوبو الفروع.</Text>
      {today.data?.length ? (
        <Card tone="container" style={{ gap: space.xs }}>
          <Text variant="heading" style={{ color: c.onPrimaryContainer }} accessibilityRole="header">في مثل هذا اليوم</Text>
          {today.data.map((r) => (
            <View key={r.id} accessible accessibilityLabel={`${r.fullName}، ${anniversaryText(r)}`}>
              <Text style={{ color: c.onPrimaryContainer }}>{r.fullName}</Text>
              <Text variant="caption" style={{ color: c.onPrimaryContainer }}>{anniversaryText(r)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <View style={{ marginHorizontal: -space.lg }}><ChipRow>{KINDS.map((k) => <Chip key={k.label} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />)}</ChipRow></View>
      <Field label="ابحث بالاسم" value={q} onChangeText={setQ} returnKeyType="search" placeholder="اكتب جزءًا من الاسم" />
      <SectionTitle>{kind === 'martyr' ? 'الشهداء' : kind === 'deceased' ? 'المتوفون' : 'كل من رحل'}</SectionTitle>
      {list.isLoading ? <SkeletonList /> : list.isError && !items.length ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
        : !items.length ? <EmptyState icon="memorial" title={term ? 'لا نتائج' : 'لا أسماء مسجلة'} body={term ? 'جرّب جزءًا آخر من الاسم.' : 'تظهر هنا الأسماء عند تسجيل الوفاة في سجل العائلة.'} />
        : (
          <View>
            {items.map((r) => (
              <ListRow key={r.id} icon={r.vitalStatus === 'martyr' ? 'martyr' : 'deceased'} leading={r.photoId ? <Avatar name={r.fullName} size={44} photoId={r.photoId} /> : undefined} title={r.fullName}
                subtitle={[word(r), r.deathDate ? formatDate(r.deathDate) : 'التاريخ غير مسجل', r.branchName].filter(Boolean).join(' · ')}
                onPress={() => router.push(`/tree/${r.id}`)} label={`${r.fullName}، ${word(r)}، عرض الشجرة`} />
            ))}
            {list.hasNextPage ? <Button variant="secondary" label="عرض المزيد" onPress={() => list.fetchNextPage()} busy={list.isFetchingNextPage} /> : null}
          </View>
        )}
    </Screen>
  );
}
