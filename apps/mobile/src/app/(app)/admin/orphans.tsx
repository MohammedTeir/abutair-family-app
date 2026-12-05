import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { OrphanRow } from '@abutair/shared';
import { Field } from '@/components/field';
import { Badge, Chip, ChipRow, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { OfflineBanner } from '@/components/screen';
import { api, errorMessage } from '@/lib/api';
import { ORPHAN_KIND } from '@/lib/labels';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

export default function Orphans() {
  const params = useLocalSearchParams<{ sponsored?: string }>(); const { c } = useTheme();
  const [sponsored, setSponsored] = useState<string>(params.sponsored ?? ''); const [q, setQ] = useState('');
  const query = useQuery({ queryKey: ['admin', 'orphans', sponsored], queryFn: () => api<OrphanRow[]>(`/admin/orphans?sponsored=${sponsored}`) });
  const rows = (query.data ?? []).filter((o) => !q.trim() || o.fullName.includes(q.trim()));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <OfflineBanner />
      <View style={{ padding: space.lg, paddingBottom: 0 }}><Field label="بحث بالاسم" value={q} onChangeText={setQ} /></View>
      <ChipRow>
        <Chip label="الكل" selected={!sponsored} onPress={() => setSponsored('')} />
        <Chip label="غير مكفولين" selected={sponsored === 'no'} onPress={() => setSponsored('no')} />
        <Chip label="مكفولون" selected={sponsored === 'yes'} onPress={() => setSponsored('yes')} />
      </ChipRow>
      {query.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View> : query.isError ? <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} /> : (
        <FlashList data={rows} keyExtractor={(o) => o.id} onRefresh={() => query.refetch()} refreshing={query.isRefetching}
          ListEmptyComponent={<EmptyState icon="orphan" title={sponsored === 'no' ? 'لا يوجد أيتام غير مكفولين' : 'لا يوجد أيتام في السجل'} body={q ? 'جرّب اسمًا آخر.' : undefined} />}
          renderItem={({ item }) => (
            <ListRow title={item.fullName} subtitle={`${item.age} سنة · ${item.branchName} · ${ORPHAN_KIND[item.kind]}${item.providerName ? ` · المعيل: ${item.providerName}` : ' · لا معيل مسجّل'}`}
              badges={<Badge kind={item.sponsored ? 'sponsored' : 'unsponsored'} />} onPress={() => router.push(`/admin/orphan/${item.id}`)} />
          )} />
      )}
    </View>
  );
}
