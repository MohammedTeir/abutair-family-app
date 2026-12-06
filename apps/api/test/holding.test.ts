import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, signIn, seedRegistry, B1 } from './helpers';

const HOLD = 'b-hold';
beforeAll(async () => {
  await seedRegistry();
  const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
  await env.DB.batch([
    s(`INSERT INTO branches (id, name, is_holding) VALUES (?, 'بلا فرع', 1)`, HOLD),
    s(`INSERT INTO persons (id, full_name, gender, birth_date) VALUES ('hx-head', 'رب أسرة بلا فرع', 'm', '1970-01-01'), ('hx-son', 'ابن أسرة بلا فرع', 'm', '2000-01-01')`),
    s(`INSERT INTO persons (id, full_name, gender, vital_status, branch_id) VALUES ('hx-gf', 'جد بلا أسرة', 'm', 'deceased', ?), ('hx-other', 'شخص لا علاقة له', 'm', 'deceased', ?)`, HOLD, HOLD),
    s(`UPDATE persons SET father_id = 'hx-gf' WHERE id = 'hx-head'`),
    s(`UPDATE persons SET father_id = 'hx-head' WHERE id = 'hx-son'`),
    s(`INSERT INTO households (id, branch_id, head_person_id) VALUES ('hx', ?, 'hx-head')`, HOLD),
    s(`INSERT INTO household_members (person_id, household_id, relation) VALUES ('hx-head', 'hx', 'head'), ('hx-son', 'hx', 'child')`),
    s(`INSERT INTO persons (id, full_name, gender, birth_date) VALUES ('hy-head', 'رب ثان بلا فرع', 'm', '1965-01-01'), ('hy-son', 'ابن ثان بلا فرع', 'm', '1995-01-01')`),
    s(`INSERT INTO households (id, branch_id, head_person_id) VALUES ('hy', ?, 'hy-head')`, HOLD),
    s(`INSERT INTO household_members (person_id, household_id, relation) VALUES ('hy-head', 'hy', 'head'), ('hy-son', 'hy', 'child')`),
  ]);
});

describe('holding branch and moving a household (D49)', () => {
  it('is hidden from members and the family totals, listed last in the join picker (D55); the high committee sees it', async () => {
    const member = await makeUser('member', { branchId: B1 });
    expect((await api('/branches', { token: member.token })).json.some((b: any) => b.id === HOLD)).toBe(false);
    const picker = (await api('/join/branches', { token: member.token })).json;
    expect(picker.at(-1)).toMatchObject({ id: HOLD, isHolding: 1 });
    const hc = await makeUser('high_committee');
    const hold = (await api('/branches', { token: hc.token })).json.find((b: any) => b.id === HOLD);
    expect(hold).toMatchObject({ isHolding: true, households: 2 });
    const stats = (await api('/stats', { token: member.token })).json;
    const real = (await env.DB.prepare('SELECT COUNT(*) AS n FROM branches WHERE is_holding = 0').first<{ n: number }>())!.n;
    expect(stats.branches).toBe(real);
    expect((await api('/admin/invite-codes', { token: hc.token, body: { branchId: HOLD, maxUses: 1 } })).status).toBe(404); // D54: no invite codes
  });

  it('only the high committee moves; the household, accounts and its household-less ancestors follow; audited; both caches cleared', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await api('/admin/households/hx/branch', { method: 'PATCH', token: rep.token, body: { branchId: B1 } })).status).toBe(403);
    const head = await makeUser('head', { branchId: HOLD, personId: 'hx-head' });
    const hc = await makeUser('high_committee');
    await env.CACHE.put(`census:${HOLD}`, '{}'); await env.CACHE.put(`census:${B1}`, '{}');
    const r = await api('/admin/households/hx/branch', { method: 'PATCH', token: hc.token, body: { branchId: B1 } });
    expect(r.status).toBe(200);
    expect((await env.DB.prepare(`SELECT branch_id FROM households WHERE id = 'hx'`).first<{ branch_id: string }>())!.branch_id).toBe(B1);
    expect((await env.DB.prepare('SELECT branch_id FROM users WHERE id = ?').bind(head.userId).first<{ branch_id: string }>())!.branch_id).toBe(B1);
    expect((await env.DB.prepare(`SELECT branch_id FROM persons WHERE id = 'hx-gf'`).first<{ branch_id: string }>())!.branch_id).toBe(B1);
    expect((await env.DB.prepare(`SELECT branch_id FROM persons WHERE id = 'hx-other'`).first<{ branch_id: string }>())!.branch_id).toBe(HOLD); // not related: stays
    expect(await env.CACHE.get(`census:${HOLD}`)).toBeNull(); expect(await env.CACHE.get(`census:${B1}`)).toBeNull();
    const log = await env.DB.prepare(`SELECT meta FROM audit_log WHERE action = 'household.move' AND entity_id = 'hx'`).first<{ meta: string }>();
    expect(JSON.parse(log!.meta)).toEqual({ from: HOLD, to: B1 });
    // The new branch's rep can now edit the ancestor.
    expect((await api('/admin/persons/hx-gf', { method: 'PATCH', token: rep.token, body: { notes: 'مراجعة' } })).status).toBe(200);
  });

  it('D69: the name search ignores hamza forms and spaces', async () => {
    const u = await signIn();
    await env.DB.prepare(`UPDATE persons SET full_name = 'ابن ثان أبو طير' WHERE id = 'hy-son'`).run();
    for (const q of ['ابوطير', 'ابو طير', 'ثان ابو طير', 'إبن']) {
      const found = (await api(`/join/candidates?branchId=${HOLD}&q=${encodeURIComponent(q)}`, { token: u.token })).json;
      expect(found.map((p: any) => p.id)).toContain('hy-son');
    }
    await env.DB.prepare(`UPDATE persons SET full_name = 'ابن ثان' WHERE id = 'hy-son'`).run();
  });

  it('D55: a person under the holding branch joins a real branch they choose; on approval the household moves there', async () => {
    const u = await signIn();
    const found = (await api(`/join/candidates?branchId=${HOLD}&q=${encodeURIComponent('ابن ثان')}`, { token: u.token })).json;
    expect(found.map((p: any) => p.id)).toEqual(['hy-son']);
    expect((await api('/join', { token: u.token, body: { branchId: HOLD, personId: 'hy-son' } })).status).toBe(400); // a request names a real branch
    const j = await api('/join', { token: u.token, body: { branchId: B1, personId: 'hy-son' } });
    expect(j.status).toBe(200);
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const item = (await api('/admin/requests', { token: rep.token })).json.find((r: any) => r.id === j.json.requestId);
    expect(item.subtitle).toContain('بلا فرع');
    await env.CACHE.put(`census:${HOLD}`, '{}');
    expect((await api(`/admin/requests/join/${j.json.requestId}/decide`, { token: rep.token, body: { decision: 'approve' } })).status).toBe(200);
    expect((await env.DB.prepare(`SELECT branch_id FROM households WHERE id = 'hy'`).first<{ branch_id: string }>())!.branch_id).toBe(B1);
    expect(await env.DB.prepare('SELECT status, role, branch_id, person_id FROM users WHERE id = ?').bind(u.userId).first()).toEqual({ status: 'active', role: 'member', branch_id: B1, person_id: 'hy-son' });
    const log = await env.DB.prepare(`SELECT meta FROM audit_log WHERE action = 'household.move' AND entity_id = 'hy'`).first<{ meta: string }>();
    expect(JSON.parse(log!.meta)).toMatchObject({ from: HOLD, to: B1, via: 'join' });
    expect(await env.CACHE.get(`census:${HOLD}`)).toBeNull();
  });
});
