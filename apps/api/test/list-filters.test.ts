// D78: the audit log and the users list filter on the server, across every row and not only the first page.
import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';

let hc: Awaited<ReturnType<typeof makeUser>>;
beforeAll(async () => {
  await seedRegistry();
  hc = await makeUser('high_committee');
  await env.DB.prepare(`UPDATE persons SET full_name = 'أحمد لجنة الفلتر' WHERE id = 'p-f1'`).run();
  await env.DB.prepare('UPDATE users SET person_id = ? WHERE id = ?').bind('p-f1', hc.userId).run();
  const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
  await env.DB.batch([
    s(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id, created_at) VALUES ('af1', ?, 'household.move', 'household', 'h-1', '2020-01-01T10:00:00.000Z')`, hc.userId),
    s(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id) VALUES ('af2', ?, 'export', 'households', NULL)`, hc.userId),
    s(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id) VALUES ('af3', NULL, 'question_login.fail', 'user', NULL)`),
  ]);
});

describe('audit log filters (D78)', () => {
  const ids = async (qs: string) => (await api(`/admin/audit?${qs}`, { token: hc.token })).json.map((r: any) => r.id);
  it('by group of actions', async () => {
    const reg = await ids('group=registry'); expect(reg).toContain('af1'); expect(reg).not.toContain('af2'); expect(reg).not.toContain('af3');
    const acc = await ids('group=access'); expect(acc).toContain('af3'); expect(acc).not.toContain('af1');
    expect(await ids('group=export')).toContain('af2');
  });
  it('by name, ignoring hamza and spaces, and by account', async () => {
    const byName = await ids(`q=${encodeURIComponent('احمد لجنه')}`); expect(byName).toEqual(expect.arrayContaining(['af1', 'af2'])); expect(byName).not.toContain('af3');
    const byActor = await ids(`actorId=${hc.userId}`); expect(byActor).toContain('af1'); expect(byActor).not.toContain('af3');
  });
  it('by start day', async () => {
    const recent = await ids('since=2021-01-01'); expect(recent).toContain('af2'); expect(recent).not.toContain('af1');
    expect(await ids('since=bad')).toContain('af1'); // an invalid date is ignored
  });
});

describe('users list filters (D78)', () => {
  it('filters by status, role and branch on the server, and pages', async () => {
    const rep = await makeUser('branch_rep', { branchId: B2 });
    await env.DB.prepare(`UPDATE users SET status = 'blocked' WHERE id = ?`).bind(rep.userId).run();
    const get = async (qs: string) => (await api(`/admin/users?${qs}`, { token: hc.token })).json as any[];
    expect((await get('status=blocked')).every((u) => u.status === 'blocked')).toBe(true);
    expect((await get('status=blocked')).map((u) => u.id)).toContain(rep.userId);
    expect((await get('role=branch_rep')).every((u) => u.role === 'branch_rep')).toBe(true);
    expect((await get(`branchId=${B1}`)).map((u) => u.id)).not.toContain(rep.userId);
    const all = await get(''); expect((await get('offset=1')).length).toBe(Math.min(100, all.length - 1));
    expect((await get('role=nonsense')).length).toBe(all.length); // an unknown value is ignored
  });
});
