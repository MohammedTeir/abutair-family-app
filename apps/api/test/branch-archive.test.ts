// D77: selecting households in a branch and moving them together; renaming and archiving a branch.
import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';

const OLD = 'b-old'; const NEW = 'b-new';
beforeAll(async () => {
  await seedRegistry();
  const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
  await env.DB.batch([
    s(`INSERT INTO branches (id, name) VALUES (?, 'فرع قديم'), (?, 'فرع جديد')`, OLD, NEW),
    s(`INSERT INTO persons (id, full_name, gender, vital_status, branch_id) VALUES ('m-gf', 'جد بلا أسرة', 'm', 'deceased', ?)`, OLD),
    s(`INSERT INTO persons (id, full_name, gender) VALUES ('m1-head', 'رب أول', 'm'), ('m2-head', 'رب ثان', 'm'), ('m3-head', 'رب ثالث', 'm')`),
    s(`UPDATE persons SET father_id = 'm-gf' WHERE id = 'm1-head'`),
    s(`INSERT INTO households (id, branch_id, head_person_id) VALUES ('m1', ?, 'm1-head'), ('m2', ?, 'm2-head'), ('m3', ?, 'm3-head')`, OLD, OLD, OLD),
    s(`INSERT INTO household_members (person_id, household_id, relation) VALUES ('m1-head', 'm1', 'head'), ('m2-head', 'm2', 'head'), ('m3-head', 'm3', 'head')`),
  ]);
});

const branchOf = async (h: string) => (await env.DB.prepare('SELECT branch_id FROM households WHERE id = ?').bind(h).first<{ branch_id: string }>())!.branch_id;

describe('moving a selection of households (D77)', () => {
  it('only the high committee; unknown ids move nothing', async () => {
    const rep = await makeUser('branch_rep', { branchId: OLD });
    expect((await api('/admin/households/move', { token: rep.token, body: { ids: ['m1'], branchId: NEW } })).status).toBe(403);
    const hc = await makeUser('high_committee');
    expect((await api('/admin/households/move', { token: hc.token, body: { ids: ['m1', 'nope'], branchId: NEW } })).status).toBe(404);
    expect(await branchOf('m1')).toBe(OLD);
    expect((await api('/admin/households/move', { token: hc.token, body: { ids: [], branchId: NEW } })).status).toBe(400);
  });

  it('moves the selected households with their accounts and ancestors, one audit row each, both caches cleared', async () => {
    const hc = await makeUser('high_committee');
    const head = await makeUser('head', { branchId: OLD, personId: 'm1-head' });
    await env.CACHE.put(`census:${OLD}`, '{}'); await env.CACHE.put(`census:${NEW}`, '{}');
    const r = await api('/admin/households/move', { token: hc.token, body: { ids: ['m1', 'm2', 'm1'], branchId: NEW } });
    expect(r.status).toBe(200); expect(r.json.moved).toBe(2);
    expect(await branchOf('m1')).toBe(NEW); expect(await branchOf('m2')).toBe(NEW); expect(await branchOf('m3')).toBe(OLD);
    expect((await env.DB.prepare('SELECT branch_id FROM users WHERE id = ?').bind(head.userId).first<{ branch_id: string }>())!.branch_id).toBe(NEW);
    expect((await env.DB.prepare(`SELECT branch_id FROM persons WHERE id = 'm-gf'`).first<{ branch_id: string }>())!.branch_id).toBe(NEW);
    const logs = await env.DB.prepare(`SELECT entity_id, meta FROM audit_log WHERE action = 'household.move' AND entity_id IN ('m1','m2') ORDER BY entity_id`).all<{ entity_id: string; meta: string }>();
    expect(logs.results.map((l) => l.entity_id)).toEqual(['m1', 'm2']);
    expect(JSON.parse(logs.results[0].meta)).toEqual({ from: OLD, to: NEW, bulk: 2 });
    expect(await env.CACHE.get(`census:${OLD}`)).toBeNull(); expect(await env.CACHE.get(`census:${NEW}`)).toBeNull();
  });
});

describe('renaming and archiving a branch (D77)', () => {
  it('renames; a taken name is refused; the holding branch keeps its name', async () => {
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/branches/${NEW}`, { method: 'PATCH', token: hc.token, body: { name: 'فرع أ' } })).status).toBe(409);
    expect((await api(`/admin/branches/${NEW}`, { method: 'PATCH', token: hc.token, body: { name: 'فرع الوادي' } })).status).toBe(200);
    expect((await env.DB.prepare('SELECT name FROM branches WHERE id = ?').bind(NEW).first<{ name: string }>())!.name).toBe('فرع الوادي');
    await env.DB.prepare(`INSERT OR IGNORE INTO branches (id, name, is_holding) VALUES ('b-hold2', 'بلا فرع ٢', 1)`).run();
    expect((await api('/admin/branches/b-hold2', { method: 'PATCH', token: hc.token, body: { name: 'اسم آخر' } })).status).toBe(400);
    expect((await api('/admin/branches/b-hold2/archive', { method: 'POST', token: hc.token })).status).toBe(400);
  });

  it('refuses while households, accounts or pending join requests remain, and says what is left', async () => {
    const hc = await makeUser('high_committee');
    const r = await api(`/admin/branches/${OLD}/archive`, { method: 'POST', token: hc.token });
    expect(r.status).toBe(409); expect(r.json.message).toContain('1 أسرة');
    expect((await env.DB.prepare('SELECT archived_at FROM branches WHERE id = ?').bind(OLD).first<{ archived_at: string | null }>())!.archived_at).toBeNull();
  });

  it('archives an empty branch: hidden from lists, pickers and totals, refuses new households and moves; restore brings it back', async () => {
    const hc = await makeUser('high_committee');
    expect((await api('/admin/households/move', { token: hc.token, body: { ids: ['m3'], branchId: NEW } })).status).toBe(200);
    // The rep account made in the first test is still on the old branch: it blocks the archive until moved.
    const blocked = await api(`/admin/branches/${OLD}/archive`, { method: 'POST', token: hc.token });
    expect(blocked.status).toBe(409); expect(blocked.json.message).toContain('حساب');
    await env.DB.prepare(`UPDATE users SET branch_id = ? WHERE branch_id = ?`).bind(NEW, OLD).run();
    expect((await api(`/admin/branches/${OLD}/archive`, { method: 'POST', token: hc.token })).status).toBe(200);
    const member = await makeUser('member', { branchId: B1 });
    expect((await api('/branches', { token: hc.token })).json.some((b: any) => b.id === OLD)).toBe(false);
    expect((await api('/join/branches', { token: member.token })).json.some((b: any) => b.id === OLD)).toBe(false);
    expect((await api('/admin/branches/archived', { token: hc.token })).json.map((b: any) => b.id)).toContain(OLD);
    expect((await api('/admin/branches/archived', { token: member.token })).status).toBe(403);
    expect((await api('/admin/households/move', { token: hc.token, body: { ids: ['m3'], branchId: OLD } })).json.error).toBe('branch_archived');
    expect((await api('/admin/households', { token: hc.token, body: { branchId: OLD, head: { fullName: 'رب جديد', gender: 'm' } } })).status).toBe(400);
    const log = await env.DB.prepare(`SELECT 1 FROM audit_log WHERE action = 'branch.archive' AND entity_id = ?`).bind(OLD).first();
    expect(log).not.toBeNull();
    expect((await api(`/admin/branches/${OLD}/restore`, { method: 'POST', token: hc.token })).status).toBe(200);
    expect((await api('/branches', { token: hc.token })).json.some((b: any) => b.id === OLD)).toBe(true);
  });
});
