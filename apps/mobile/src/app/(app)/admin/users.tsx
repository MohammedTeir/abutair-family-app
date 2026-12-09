import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, type Role } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Chip, ChipRow, EmptyState, ErrorState, ListRow, SkeletonList, Badge } from '@/components/ui';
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
  const [status, setStatus] = useState<'all' | 'pending' | 'blocked' | 'active'>('all');
  const [role, setRole] = useState<'all' | Role>('all'); const [branch, setBranch] = useState('all');
  const [sel, setSel] = useState<U | null>(null);
  // D78: the filters go to the server, so they cover every account, 100 at a time.
  const params = (offset: number) => new URLSearchParams({ q: q.trim(), offset: String(offset), ...(status !== 'all' ? { status } : {}), ...(role !== 'all' ? { role } : {}), ...(branch !== 'all' ? { branchId: branch } : {}) }).toString();
  const users = useInfiniteQuery({ queryKey: ['admin', 'users', q.trim(), status, role, branch], queryFn: ({ pageParam }) => api<U[]>(`/admin/users?${params(pageParam)}`),
    initialPageParam: 0, getNextPageParam: (last, all) => (last.length === 100 ? all.length * 100 : undefined) });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<{ id: string; name: string }[]>('/branches') });
  const visibleUsers = users.data?.pages.flat() ?? [];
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
      <ChipRow>
        <Chip label="كل الحالات" selected={status === 'all'} onPress={() => setStatus('all')} />
        <Chip label="بانتظار الموافقة" selected={status === 'pending'} onPress={() => setStatus('pending')} />
        <Chip label="موقوف" selected={status === 'blocked'} onPress={() => setStatus('blocked')} />
        <Chip label="نشط" selected={status === 'active'} onPress={() => setStatus('active')} />
      </ChipRow>
      <ChipRow>
        <Chip label="كل الصلاحيات" selected={role === 'all'} onPress={() => setRole('all')} />
        {ROLES.map((r) => <Chip key={r} label={ROLE_LABELS[r]} selected={role === r} onPress={() => setRole(r)} />)}
      </ChipRow>
      {branches.data?.length ? <ChipRow>
        <Chip label="كل الفروع" selected={branch === 'all'} onPress={() => setBranch('all')} />
        {branches.data.map((b) => <Chip key={b.id} label={b.name} selected={branch === b.id} onPress={() => setBranch(b.id)} />)}
      </ChipRow> : null}
      {users.isLoading ? <SkeletonList /> : users.isError ? <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
        : visibleUsers.length === 0 ? <EmptyState icon="provider" title="لا مستخدمين" body="جرّب تغيير الفلاتر أو البحث باسم آخر." />
        : visibleUsers.map((u) => <ListRow key={u.id} title={title(u)} subtitle={subtitle(u)} badges={u.status === 'blocked' ? <Badge kind="adminOnly" text="موقوف" /> : undefined} onPress={() => open(u)} />)}
      {users.hasNextPage ? <Button variant="secondary" label="عرض المزيد" busy={users.isFetchingNextPage} onPress={() => users.fetchNextPage()} /> : null}
      <ActionSheet visible={!!sel} title={sel ? `${title(sel)} · الصلاحية الحالية: ${ROLE_LABELS[sel.role]}` : undefined} actions={sel ? actions(sel) : []} onClose={() => setSel(null)} />
    </Screen>
  );
}
