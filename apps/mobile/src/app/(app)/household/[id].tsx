import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { HouseholdDetail } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { ErrorState, SkeletonList } from '@/components/ui';
import { HouseholdView } from '@/screens/household-view';
import { useState } from 'react';
import { StatusCard } from '@/screens/status-card';
import { ProfileCard } from '@/screens/profile-card';
import { printFamilyFile } from '@/lib/print';
import { toast } from '@/components/toast';
import { canReadNeeds, canSeeHouseholdDetails } from '@abutair/shared';
import { api, errorMessage } from '@/lib/api';
import { useMe, toActor } from '@/hooks/use-me';

export default function HouseholdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe();
  const q = useQuery({ queryKey: ['household', id], queryFn: () => api<HouseholdDetail>(`/households/${id}`) });
  const canEdit = !!q.data && (me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === q.data.branchId));
  const [printing, setPrinting] = useState(false);
  const print = async () => { setPrinting(true); try { await printFamilyFile(id); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setPrinting(false); } };
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: q.data?.head ? `أسرة ${q.data.head.fullName.split(' ').slice(0, 2).join(' ')}` : 'الأسرة' }} />
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <HouseholdView h={q.data!} />
          {me && (me.householdId === id || canReadNeeds(toActor(me), q.data!.branchId)) ? <StatusCard householdId={id} canEdit={canEdit} /> : null}
          {me && canSeeHouseholdDetails(toActor(me), q.data!.branchId, id) ? <ProfileCard householdId={id} canEdit={canEdit} canSetPriority={canEdit} /> : null}
          {me?.role === 'high_committee' ? <Button variant="secondary" icon="print" label="ملف الأسرة للطباعة (PDF)" onPress={print} busy={printing} hint="سري: فيه بيانات صحية وأرقام تواصل. يُسجَّل في سجل التدقيق" /> : null}
          {me?.role === 'high_committee' ? <Button variant="secondary" icon="branch" label="نقل إلى فرع آخر" onPress={() => router.push({ pathname: '/admin/household-move', params: { id, from: q.data!.branchId } })} testID="household-move" /> : null}
          {canEdit ? <Button variant="secondary" icon="add" label="إضافة فرد" onPress={() => router.push({ pathname: '/admin/person-new', params: { householdId: id } })} /> : null}
        </>
      )}
    </Screen>
  );
}
