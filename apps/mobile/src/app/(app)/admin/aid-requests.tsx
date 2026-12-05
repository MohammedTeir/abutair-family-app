import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AID_REQUEST_STATUS_LABELS, AID_REQUEST_TYPE_LABELS, type AidRequest } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Chip, ChipRow, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { space } from '@/theme';

const TABS = [{ k: 'open', l: 'المفتوحة' }, { k: 'pending', l: 'جديدة' }, { k: 'done', l: 'منفّذة' }, { k: 'all', l: 'الكل' }];
/** D34: aid requests from heads of household. Rep: own branch; committees: all. */
export default function AidRequests() {
  const [status, setStatus] = useState('open');
  const q = useQuery({ queryKey: ['admin', 'aid-requests', status], queryFn: () => api<AidRequest[]>(`/admin/aid-requests?status=${status}`) });
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <View style={{ marginHorizontal: -space.lg }}><ChipRow>{TABS.map((t) => <Chip key={t.k} label={t.l} selected={status === t.k} onPress={() => setStatus(t.k)} />)}</ChipRow></View>
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !q.data?.length ? <EmptyState icon="aid" title="لا طلبات" body="تصل هنا طلبات المساعدة التي يرسلها أرباب الأسر من تبويب أسرتي." />
        : q.data.map((r) => (
          <ListRow key={r.id} icon="aid" title={`${AID_REQUEST_TYPE_LABELS[r.type]} · ${r.headName ?? 'أسرة'}`}
            subtitle={`${r.branchName} · ${AID_REQUEST_STATUS_LABELS[r.status]} · ${relativeTime(r.createdAt)}\n${r.description}`}
            onPress={() => router.push({ pathname: '/admin/aid-request', params: { id: r.id, status } })} />
        ))}
    </Screen>
  );
}
