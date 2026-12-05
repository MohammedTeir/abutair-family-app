import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Branch, DirectoryRow } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Text } from '@/components/text';
import { EmptyState, ErrorState, ListRow, SkeletonList, SectionTitle } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';

export default function Family() {
  const [q, setQ] = useState(''); const { me } = useMe();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const search = useQuery({ queryKey: ['directory', q.trim()], queryFn: () => api<DirectoryRow[]>(`/directory?q=${encodeURIComponent(q.trim())}`), enabled: q.trim().length >= 2 });
  return (
    <Screen onRefresh={() => branches.refetch()} refreshing={branches.isRefetching}>
      <Field label="ابحث عن فرد من العائلة" value={q} onChangeText={setQ} returnKeyType="search" placeholder="اكتب جزءًا من الاسم" />
      {q.trim().length >= 2 ? (
        search.isLoading ? <SkeletonList count={3} /> : search.isError ? <ErrorState message={errorMessage(search.error)} onRetry={() => search.refetch()} />
          : search.data!.length === 0 ? <EmptyState icon="search" title="لا نتائج" body="تأكد من كتابة الاسم، أو جرّب جزءًا منه." />
          : <View>{search.data!.map((p) => <ListRow key={p.personId} title={p.fullName} subtitle={p.branchName} onPress={() => router.push(`/person/${p.personId}`)} />)}</View>
      ) : (
        <>
          <SectionTitle>الفروع</SectionTitle>
          {branches.isLoading ? <SkeletonList /> : branches.isError && !branches.data ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} />
            : branches.data!.length === 0 ? <EmptyState icon="branch" title="لم تُضف فروع بعد" body={me?.role === 'high_committee' ? 'أضف الفروع من لوحة الإدارة.' : 'ستظهر الفروع عند إضافتها من اللجنة.'} action={me?.role === 'high_committee' ? { label: 'إضافة فرع', onPress: () => router.push('/admin/branch-new') } : undefined} />
            : <View>{branches.data!.map((b) => <ListRow key={b.id} icon="branch" title={b.name} subtitle={`${b.households} أسرة`} onPress={() => router.push({ pathname: '/branch/[id]', params: { id: b.id, name: b.name } })} />)}</View>}
          <Text variant="caption" color="muted">تظهر لك أسماء الأسر فقط. التفاصيل الكاملة لأفراد الأسرة ومندوب الفرع واللجنة.</Text>
        </>
      )}
    </Screen>
  );
}
