import type { z } from 'zod';
import type { recipientFilterSchema } from '@abutair/shared';
import type { Env } from '../env';
import { all, run } from './db';
import { pushToUsers } from './push';

export type Selector = { sql: string; params: unknown[] };
type Filter = z.infer<typeof recipientFilterSchema>;

/** Households matching a filter. `forcedBranch` pins a branch rep (or a branch campaign) to one branch whatever the filter says. */
export function householdFilterSql(f: Filter, forcedBranch: string | null): Selector {
  const where: string[] = []; const params: unknown[] = [];
  const branch = forcedBranch ?? f.branchId ?? null;
  if (branch) { where.push('h.branch_id = ?'); params.push(branch); }
  if (f.governorate) { where.push('s.governorate = ?'); params.push(f.governorate); }
  if (f.livingStatus) { where.push('s.status = ?'); params.push(f.livingStatus); }
  if (f.need) { where.push('EXISTS (SELECT 1 FROM json_each(s.needs) WHERE value = ?)'); params.push(f.need); }
  if (f.maxPriority) { where.push('pr.priority IS NOT NULL AND pr.priority <= ?'); params.push(f.maxPriority); }
  return {
    sql: `SELECT h.id FROM households h LEFT JOIN household_status s ON s.household_id = h.id LEFT JOIN household_profile pr ON pr.household_id = h.id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`,
    params,
  };
}

/** Active app users linked to any household the selector returns. */
export const usersOfHouseholds = (households: Selector): Selector => ({
  sql: `SELECT u.id FROM users u JOIN household_members hm ON hm.person_id = u.person_id WHERE u.status = 'active' AND u.deleted_at IS NULL AND hm.household_id IN (${households.sql})`,
  params: households.params,
});

/**
 * D35: writes one in-app notification per user and sends a generic push.
 * The lock screen never shows the text (it may name an aid distribution); the app shows it after sign-in.
 */
export async function notifyUsers(env: Env, waitUntil: (p: Promise<unknown>) => void, users: Selector, n: { title: string; body: string; kind: string; refId: string | null }) {
  const ids = (await all<{ id: string }>(env, `SELECT DISTINCT id FROM (${users.sql})`, ...users.params)).map((r) => r.id);
  if (!ids.length) return 0;
  await run(env, `INSERT INTO notifications (id, user_id, title, body, kind, ref_id) SELECT lower(hex(randomblob(16))), id, ?, ?, ?, ? FROM (SELECT DISTINCT id FROM (${users.sql}))`,
    n.title, n.body, n.kind, n.refId, ...users.params);
  waitUntil(pushToUsers(env, ids, 'إشعار جديد من العائلة', 'افتح التطبيق للتفاصيل', { type: 'notification' }));
  return ids.length;
}
