import { useState } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, type Role } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { EmptyState, ErrorState, ListRow, SkeletonList, Badge } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

type U = { id: string; role: Role; status: string; branchId: string | null; branchName: string | null; fullName: string | null };
export default function Users() {
  const [q, setQ] = useState(''); const qc = useQueryClient();
  const users = useQuery({ queryKey: ['admin', 'users', q.trim()], queryFn: () => api<U[]>(`/admin/users?q=${encodeURIComponent(q.trim())}`) });
  const update = async (u: U, body: Record<string, unknown>, msg: string) => {
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast(msg); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  const open = (u: U) => Alert.alert(u.fullName ?? 'مستخدم', `الصلاحية الحالية: ${ROLE_LABELS[u.role]}`, [
    ...ROLES.filter((r) => r !== u.role).map((r) => ({ text: `جعله: ${ROLE_LABELS[r]}`, onPress: () => update(u, { role: r }, 'تم تغيير الصلاحية') })),
    u.status === 'blocked' ? { text: 'إلغاء الإيقاف', onPress: () => update(u, { status: 'active' }, 'أُعيد تفعيل الحساب') } : { text: 'إيقاف الحساب', style: 'destructive' as const, onPress: () => update(u, { status: 'blocked' }, 'أُوقف الحساب وأُنهيت جلساته') },
    { text: 'إلغاء', style: 'cancel' as const },
  ]);
  return (
    <Screen>
      <Field label="بحث بالاسم" value={q} onChangeText={setQ} />
      {users.isLoading ? <SkeletonList /> : users.isError ? <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
        : users.data!.length === 0 ? <EmptyState icon="provider" title="لا مستخدمين" />
        : users.data!.map((u) => <ListRow key={u.id} title={u.fullName ?? 'بلا اسم'} subtitle={`${ROLE_LABELS[u.role]}${u.branchName ? ` · ${u.branchName}` : ''}${u.status === 'pending' ? ' · بانتظار الموافقة' : ''}`} badges={u.status === 'blocked' ? <Badge kind="adminOnly" text="موقوف" /> : undefined} onPress={() => open(u)} />)}
    </Screen>
  );
}
