import { useState } from 'react';
import { Pressable } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { HouseholdDetail } from '@abutair/shared';
import { canReadNeeds, canSeeHouseholdDetails } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { ErrorState, SkeletonList } from '@/components/ui';
import { Icon } from '@/components/icon';
import { ActionSheet, type SheetAction } from '@/components/chat/action-sheet';
import { HouseholdView } from '@/screens/household-view';
import { StatusCard } from '@/screens/status-card';
import { ProfileCard } from '@/screens/profile-card';
import { printFamilyFile } from '@/lib/print';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { useMe, toActor } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';

export default function HouseholdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe(); const { c } = useTheme();
  const q = useQuery({ queryKey: ['household', id], queryFn: () => api<HouseholdDetail>(`/households/${id}`) });
  const canEdit = !!q.data && (me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === q.data.branchId));
  const hc = me?.role === 'high_committee';
  const [menu, setMenu] = useState(false);
  const print = async () => {
    toast('جارٍ تجهيز ملف الأسرة…');
    try { await printFamilyFile(id); } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  // D80: admin tools sit in one menu at the top, so the page reads the same for the family and for admins.
  const actions: SheetAction[] = q.data ? [
    ...(canEdit ? [{ icon: 'add' as const, label: 'إضافة فرد', onPress: () => router.push({ pathname: '/admin/person-new', params: { householdId: id } }) }] : []),
    ...(hc ? [
      { icon: 'branch' as const, label: 'نقل إلى فرع آخر', onPress: () => router.push({ pathname: '/admin/household-move', params: { id, from: q.data!.branchId } }) },
      { icon: 'print' as const, label: 'ملف الأسرة للطباعة (سري، يُسجَّل في التدقيق)', onPress: print },
    ] : []),
    { icon: 'close', label: 'إلغاء', onPress: () => {} },
  ] : [];
  const title = q.data?.head ? `أسرة ${q.data.head.fullName.split(' ').slice(0, 2).join(' ')}` : 'الأسرة';
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title, headerRight: canEdit ? () => (
        <Pressable accessibilityRole="button" accessibilityLabel="خيارات الأسرة" onPress={() => setMenu(true)} hitSlop={8} style={{ padding: 8 }} testID="household-menu">
          <Icon name="settings" color={c.primary} />
        </Pressable>
      ) : undefined }} />
      <ActionSheet visible={menu} title={title} actions={actions} onClose={() => setMenu(false)} />
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <HouseholdView h={q.data!} top={me && (me.householdId === id || canReadNeeds(toActor(me), q.data!.branchId)) ? <StatusCard householdId={id} canEdit={canEdit} /> : null} />
          {me && canSeeHouseholdDetails(toActor(me), q.data!.branchId, id) ? <ProfileCard householdId={id} canEdit={canEdit} canSetPriority={canEdit} /> : null}
        </>
      )}
    </Screen>
  );
}
