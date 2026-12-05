import { useQuery } from '@tanstack/react-query';
import type { Me } from '@abutair/shared';
import { isAdminRole } from '@abutair/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export function useMe() {
  const signedIn = useSession((s) => !!s.tokens);
  const q = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), enabled: signedIn, refetchInterval: (query) => (query.state.data?.status === 'pending' ? 15_000 : false) });
  const me = q.data ?? null;
  return { me, query: q, isAdmin: !!me && isAdminRole(me.role) };
}

/** The signed-in user as a role-check actor (the server re-checks everything). */
export const toActor = (me: Me) => ({ userId: me.id, role: me.role, branchId: me.branchId, personId: me.personId, householdId: me.householdId });
