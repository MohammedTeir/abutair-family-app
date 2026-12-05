import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Sponsor } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

export default function Sponsors() {
  const q = useQuery({ queryKey: ['admin', 'sponsors'], queryFn: () => api<Sponsor[]>('/admin/sponsors') });
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Button icon="add" variant="secondary" label="كافل جديد" onPress={() => router.push('/admin/sponsor-new')} />
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : q.data!.length === 0 ? <EmptyState icon="org" title="لا كافلين مسجلين" body="أضف الأفراد أو الجهات التي تكفل الأيتام." />
        : q.data!.map((s) => <ListRow key={s.id} icon={s.kind === 'org' ? 'org' : 'provider'} title={s.name} subtitle={`${s.kind === 'org' ? 'جهة' : 'فرد'} · ${s.activeCount} كفالة فعّالة${s.contact ? ` · ${s.contact}` : ''}`} />)}
    </Screen>
  );
}
