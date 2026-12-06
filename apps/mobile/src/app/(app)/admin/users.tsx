import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, type Role } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { EmptyState, ErrorState, ListRow, SkeletonList, Badge } from '@/components/ui';
import { ActionSheet, type SheetAction } from '@/components/chat/action-sheet';
import { toast } from '@/components/toast';
import { useMe } from '@/hooks/use-me';
import { formatDate } from '@/lib/format';
import { api, errorMessage } from '@/lib/api';

type U = { id: string; role: Role; status: string; branchId: string | null; branchName: string | null; fullName: string | null; createdAt?: string };

/** A pending account with no name: a phone that signed in and never sent a join request. */
const unfinished = (u: U) => !u.fullName && u.status === 'pending';

export default function Users() {
  const [q, setQ] = useState(''); const qc = useQueryClient(); const { me } = useMe();
  const [sel, setSel] = useState<U | null>(null);
  const users = useQuery({ queryKey: ['admin', 'users', q.trim()], queryFn: () => api<U[]>(`/admin/users?q=${encodeURIComponent(q.trim())}`) });
  const update = async (u: U, body: Record<string, unknown>, msg: string) => {
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast(msg); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  // A sheet, not an Alert: Android's Alert shows three buttons at most, so the rest (and the way out) were cut off.
  const actions = (u: U): SheetAction[] => [
    // An unfinished sign-up has no person yet: its role is set when its join request is approved.
    ...(unfinished(u) ? [] : ROLES.filter((r) => r !== u.role).map((r) => ({ icon: 'shield' as const, label: `جعله: ${ROLE_LABELS[r]}`, onPress: () => update(u, { role: r }, 'تم تغيير الصلاحية') }))),
    u.status === 'blocked' ? { icon: 'approve', label: 'إلغاء الإيقاف', onPress: () => update(u, { status: 'active' }, 'أُعيد تفعيل الحساب') }
      : { icon: 'block', label: 'إيقاف الحساب', danger: true, onPress: () => update(u, { status: 'blocked' }, 'أُوقف الحساب وأُنهيت جلساته') },
    { icon: 'close', label: 'إلغاء', onPress: () => {} },
  ];
  const open = (u: U) => {
    if (u.id === me?.id) { toast('هذا حسابك: لا تغيّر صلاحيتك بنفسك. يغيّرها عضو آخر في اللجنة العليا'); return; }
    setSel(u);
  };
  const title = (u: U) => (u.id === me?.id ? `${u.fullName ?? 'حسابك'} (أنت)` : u.fullName ?? 'لم يكمل التسجيل');
  const subtitle = (u: U) => (unfinished(u)
    ? `أدخل رقمه ولم يرسل طلب الانضمام${u.createdAt ? ` · ${formatDate(u.createdAt)}` : ''}`
    : `${ROLE_LABELS[u.role]}${u.branchName ? ` · ${u.branchName}` : ''}${u.status === 'pending' ? ' · بانتظار الموافقة' : ''}`);
  return (
    <Screen>
      <Field label="بحث بالاسم" value={q} onChangeText={setQ} />
      {users.isLoading ? <SkeletonList /> : users.isError ? <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
        : users.data!.length === 0 ? <EmptyState icon="provider" title="لا مستخدمين" />
        : users.data!.map((u) => <ListRow key={u.id} title={title(u)} subtitle={subtitle(u)} badges={u.status === 'blocked' ? <Badge kind="adminOnly" text="موقوف" /> : undefined} onPress={() => open(u)} />)}
      <ActionSheet visible={!!sel} title={sel ? `${title(sel)} · الصلاحية الحالية: ${ROLE_LABELS[sel.role]}` : undefined} actions={sel ? actions(sel) : []} onClose={() => setSel(null)} />
    </Screen>
  );
}
