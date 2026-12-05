import { env, SELF } from 'cloudflare:test';
import { normalizePhone, type Role } from '@abutair/shared';

export const B1 = 'b-test-1';
export const B2 = 'b-test-2';
let counter = 0;
const nextPhone = () => `+97059${String(1000000 + ++counter).slice(-7)}`;

export async function api(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await SELF.fetch(`https://api.test/v1${path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any = null; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, headers: res.headers };
}
/** Registers a new pending account (no SMS, DESIGN D41). */
export async function signIn(phone = nextPhone()) {
  const r = await api('/auth/register', { body: { phone } });
  if (r.status !== 200) throw new Error(`register failed: ${r.status} ${JSON.stringify(r.json)}`);
  return { phone, token: r.json.tokens.accessToken as string, refresh: r.json.tokens.refreshToken as string, userId: (await env.DB.prepare(`SELECT id FROM users WHERE phone = ? ORDER BY created_at DESC LIMIT 1`).bind(normalizePhone(phone)).first<{ id: string }>())!.id };
}
/** Test fixture: two branches, households with polygamy, a martyr father, orphans. All fake, test DB only. */
export async function seedRegistry() {
  const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
  await env.DB.batch([
    s('INSERT OR IGNORE INTO branches (id, name) VALUES (?, ?), (?, ?)', B1, 'فرع أ', B2, 'فرع ب'),
    s(`INSERT OR IGNORE INTO conversations (id, kind, title) VALUES ('family-channel', 'channel', 'قناة العائلة')`),
    // Household 1 (branch 1): father martyr, two wives, children
    s(`INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, vital_status, death_date) VALUES ('p-f1', 'أب أول', 'm', '1980-01-01', 'martyr', '2024-05-01')`),
    s(`INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, is_family_member) VALUES ('p-w1', 'زوجة أولى', 'f', '1984-01-01', 0), ('p-w2', 'زوجة ثانية', 'f', '1990-01-01', 0)`),
    s(`INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, father_id, mother_id) VALUES ('p-c1', 'طفل أول', 'm', '2015-01-01', 'p-f1', 'p-w1'), ('p-c2', 'طفلة ثانية', 'f', '2018-06-01', 'p-f1', 'p-w2'), ('p-c3', 'ابن كبير', 'm', '2002-01-01', 'p-f1', 'p-w1')`),
    s(`INSERT OR IGNORE INTO households (id, branch_id, head_person_id) VALUES ('h-1', ?, 'p-f1')`, B1),
    s(`INSERT OR IGNORE INTO houses (id, household_id, mother_person_id) VALUES ('ho-1', 'h-1', 'p-w1'), ('ho-2', 'h-1', 'p-w2')`),
    s(`INSERT OR IGNORE INTO household_members (person_id, household_id, house_id, relation) VALUES ('p-f1','h-1',NULL,'head'), ('p-w1','h-1','ho-1','wife'), ('p-w2','h-1','ho-2','wife'), ('p-c1','h-1','ho-1','child'), ('p-c2','h-1','ho-2','child'), ('p-c3','h-1','ho-1','child')`),
    s(`INSERT OR IGNORE INTO marriages (id, husband_id, wife_id, status) VALUES ('m-1','p-f1','p-w1','widowed'), ('m-2','p-f1','p-w2','widowed')`),
    // Household 2 (branch 2): living father
    s(`INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date) VALUES ('p-f2', 'أب ثان', 'm', '1975-01-01'), ('p-c4', 'طفل رابع', 'm', '2016-01-01')`),
    s(`UPDATE persons SET father_id = 'p-f2' WHERE id = 'p-c4'`),
    s(`INSERT OR IGNORE INTO households (id, branch_id, head_person_id) VALUES ('h-2', ?, 'p-f2')`, B2),
    s(`INSERT OR IGNORE INTO household_members (person_id, household_id, relation) VALUES ('p-f2','h-2','head'), ('p-c4','h-2','child')`),
  ]);
}
export async function makeUser(role: Role, opts: { branchId?: string | null; personId?: string | null } = {}) {
  const u = await signIn();
  await env.DB.prepare(`UPDATE users SET role = ?, status = 'active', branch_id = ?, person_id = ? WHERE id = ?`).bind(role, opts.branchId ?? null, opts.personId ?? null, u.userId).run();
  return u;
}
