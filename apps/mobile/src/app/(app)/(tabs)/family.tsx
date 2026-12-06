import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Branch, DirectoryRow, FamilyStats } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Text } from '@/components/text';
import { EmptyState, ErrorState, ListRow, SkeletonList, SectionTitle, StatTile } from '@/components/ui';
import { space } from '@/theme';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';

export default function Family() {
  const [q, setQ] = useState(''); const { me } = useMe();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api<FamilyStats>('/stats') });
  const search = useQuery({ queryKey: ['directory', q.trim()], queryFn: () => api<DirectoryRow[]>(`/directory?q=${encodeURIComponent(q.trim())}`), enabled: q.trim().length >= 2 });
  return (
    <Screen onRefresh={() => { branches.refetch(); stats.refetch(); }} refreshing={branches.isRefetching}>
      <Field label="ابحث عن فرد من العائلة" value={q} onChangeText={setQ} returnKeyType="search" placeholder="اكتب جزءًا من الاسم" />
      {q.trim().length >= 2 ? (
        search.isLoading ? <SkeletonList count={3} /> : search.isError ? <ErrorState message={errorMessage(search.error)} onRetry={() => search.refetch()} />
          : search.data!.length === 0 ? <EmptyState icon="search" title="لا نتائج" body="تأكد من كتابة الاسم، أو جرّب جزءًا منه." />
          : <View>{search.data!.map((p) => <ListRow key={p.personId} title={p.fullName} subtitle={p.branchName} onPress={() => router.push(`/person/${p.personId}`)} />)}</View>
      ) : (
        <>
          {stats.data ? (
            <View accessibilityLabel="أرقام العائلة" style={{ gap: space.sm }}>
              <SectionTitle>أرقام العائلة</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <StatTile value={stats.data.members} label="فرد من العائلة" icon="family" />
                <StatTile value={stats.data.households} label="أسرة" icon="household" />
                <StatTile value={stats.data.branches} label="فرع" icon="branch" />
                <StatTile value={stats.data.inLaws} label="من الأنساب" icon="wedding" />
                <StatTile value={stats.data.martyrs} label="شهيد" icon="martyr" onPress={() => router.push('/memorial')} />
                <StatTile value={stats.data.hafiz} label="حافظ للقرآن" icon="quran" onPress={() => router.push('/pride')} />
              </View>
              <Text variant="caption" color="muted">حسب ما سُجّل في السجل حتى الآن.</Text>
            </View>
          ) : null}
          <SectionTitle>العائلة</SectionTitle>
          <View>
            {me?.personId ? <ListRow icon="tree" title="شجرة العائلة" subtitle="ابدأ من نفسك وتنقّل بين الآباء والأبناء" onPress={() => router.push(`/tree/${me.personId}`)} /> : null}
            <ListRow icon="memorial" title="في الذاكرة" subtitle="الشهداء والمتوفون، وذكرى اليوم" onPress={() => router.push('/memorial')} />
            <ListRow icon="pride" title="فخر العائلة" subtitle="حفظة القرآن والشهادات والمتفوقون" onPress={() => router.push('/pride')} />
            <ListRow icon="history" title="تاريخ العائلة" onPress={() => router.push('/history')} />
          </View>
          {!me?.personId ? <Text variant="caption" color="muted">لعرض شجرة العائلة: ابحث عن أي فرد ثم اضغط على شجرة العائلة.</Text> : null}
          <SectionTitle>الفروع</SectionTitle>
          {branches.isLoading ? <SkeletonList /> : branches.isError && !branches.data ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} />
            : branches.data!.length === 0 ? <EmptyState icon="branch" title="لم تُضف فروع بعد" body={me?.role === 'high_committee' ? 'أضف الفروع من لوحة الإدارة.' : 'ستظهر الفروع عند إضافتها من اللجنة.'} action={me?.role === 'high_committee' ? { label: 'إضافة فرع', onPress: () => router.push('/admin/branch-new') } : undefined} />
            : <View>{branches.data!.map((b) => <ListRow key={b.id} icon="branch" title={b.name} subtitle={`${b.households} أسرة`} onPress={() => router.push({ pathname: '/branch/[id]', params: { id: b.id, name: b.name } })} />)}</View>}
          {me?.role === 'high_committee' ? <ListRow icon="inbox" title="الفروع المؤرشفة" subtitle="الفروع التي لم يعد لها حاجة، ويمكن إعادتها" onPress={() => router.push('/admin/branches-archived')} /> : null}
          <Text variant="caption" color="muted">تظهر لك أسماء الأسر فقط. التفاصيل الكاملة لأفراد الأسرة ومندوب الفرع واللجنة.</Text>
        </>
      )}
    </Screen>
  );
}
