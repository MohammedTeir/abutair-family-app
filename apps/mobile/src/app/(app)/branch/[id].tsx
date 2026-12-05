import { View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { HouseholdRow } from '@abutair/shared';
import { Badge, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { Button } from '@/components/button';
import { OfflineBanner } from '@/components/screen';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

export default function BranchScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>(); const { c } = useTheme(); const { me } = useMe();
  const q = useQuery({ queryKey: ['branch-households', id], queryFn: () => api<HouseholdRow[]>(`/branches/${id}/households`) });
  const canEdit = me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === id);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: name ?? 'الفرع', headerRight: canEdit ? () => <Button compact variant="text" icon="add" label="أسرة" onPress={() => router.push({ pathname: '/admin/household-new', params: { branchId: id } })} /> : undefined }} />
      <OfflineBanner />
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <FlashList data={q.data!} keyExtractor={(h) => h.id} onRefresh={() => q.refetch()} refreshing={q.isRefetching}
          ListEmptyComponent={<EmptyState icon="household" title="لا أسر في هذا الفرع بعد" />}
          renderItem={({ item }) => <ListRow icon="household" title={item.headName} subtitle={`${item.members} فرد`} badges={item.orphans ? <Badge kind="orphan" text={`${item.orphans} أيتام`} /> : undefined} onPress={() => router.push(`/household/${item.id}`)} />} />
      )}
    </View>
  );
}
