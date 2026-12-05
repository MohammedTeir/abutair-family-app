import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { HouseholdDetail } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, SkeletonList, ListRow } from '@/components/ui';
import { HouseholdView } from '@/screens/household-view';
import { StatusCard } from '@/screens/status-card';
import { ProfileCard } from '@/screens/profile-card';
import { MyAidCard } from '@/screens/my-aid-card';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';
import { useOutbox } from '@/lib/outbox';

export default function MyHousehold() {
  const { me } = useMe();
  const q = useQuery({ queryKey: ['my-household'], queryFn: () => api<HouseholdDetail | null>('/my-household') });
  const queued = useOutbox((s) => s.items.filter((i) => i.kind === 'change').length);
  const isHead = !!q.data && (q.data.head?.id === me?.personId || me?.role === 'head');
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList /> : q.isError && !q.data ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !q.data ? <EmptyState icon="household" title="حسابك غير مرتبط بأسرة بعد" body="سيربطك مندوب الفرع بأسرتك في السجل. يمكنك متابعة الإعلانات والمحادثات حتى ذلك الحين." />
        : (
          <>
            <HouseholdView h={q.data} />
            <StatusCard householdId={q.data.id} canEdit={isHead || me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === q.data.branchId)} />
            <ProfileCard householdId={q.data.id} canEdit={isHead || me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === q.data.branchId)} canSetPriority={me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === q.data.branchId)} />
            <MyAidCard isHead={isHead} />
            {isHead ? <Button icon="edit" label="طلب تعديل (مولود، وفاة، زواج…)" onPress={() => router.push('/household/request')} /> : null}
            <ListRow icon="audit" title="طلباتي" subtitle={queued ? `${queued} بانتظار الإرسال` : 'متابعة حالة طلبات التعديل'} onPress={() => router.push('/account/requests')} />
          </>
        )}
    </Screen>
  );
}
