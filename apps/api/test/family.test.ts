import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';

beforeAll(seedRegistry);

describe('family tree', () => {
  it('shows ancestors, mother, spouses, children and siblings with names and vital status only', async () => {
    const m = await makeUser('member');
    const t = (await api('/tree/p-c1', { token: m.token })).json;
    expect(t.person.fullName).toBe('طفل أول');
    expect(t.ancestors[0]).toMatchObject({ id: 'p-f1', vitalStatus: 'martyr' });
    expect(t.mother.id).toBe('p-w1');
    expect(t.siblings.map((s: any) => s.id).sort()).toEqual(['p-c2', 'p-c3']);
    const f = (await api('/tree/p-f1', { token: m.token })).json;
    expect(f.spouses).toHaveLength(2);
    expect(f.children).toHaveLength(3);
    expect(JSON.stringify(f)).not.toMatch(/birth|national|notes|death_date/i);
  });
  it('requires an active account and returns 404 for unknown people', async () => {
    expect((await api('/tree/p-c1')).status).toBe(401);
    const m = await makeUser('member');
    expect((await api('/tree/nobody', { token: m.token })).status).toBe(404);
  });
});

describe('memorial and anniversaries', () => {
  it('lists martyrs and the deceased, filters by kind', async () => {
    await env.DB.prepare(`INSERT OR IGNORE INTO persons (id, full_name, gender, vital_status, death_date) VALUES ('p-d1', 'متوفى تجريبي', 'm', 'deceased', '2019-05-01')`).run();
    const m = await makeUser('member');
    const all = (await api('/memorial', { token: m.token })).json;
    expect(all.items.map((r: any) => r.id)).toEqual(expect.arrayContaining(['p-f1', 'p-d1']));
    const martyrs = (await api('/memorial?kind=martyr', { token: m.token })).json;
    expect(martyrs.items.every((r: any) => r.vitalStatus === 'martyr')).toBe(true);
    expect(martyrs.items[0].branchName).toBe('فرع أ');
  });
  it('anniversaries match the month and day of earlier years only', async () => {
    const m = await makeUser('member');
    const today = (await api('/memorial/today?date=2026-05-01', { token: m.token })).json;
    expect(today.map((r: any) => [r.id, r.years]).sort()).toEqual([['p-d1', 7], ['p-f1', 2]]);
    expect((await api('/memorial/today?date=2026-05-02', { token: m.token })).json).toEqual([]);
  });
});

describe('stats, pride and achievements', () => {
  it('stats are aggregates only', async () => {
    const m = await makeUser('member');
    const s = (await api('/stats', { token: m.token })).json;
    expect(s.households).toBeGreaterThanOrEqual(2);
    expect(s.martyrs).toBeGreaterThanOrEqual(1);
    expect(s.inLaws).toBeGreaterThanOrEqual(2);
    expect(Object.values(s).every((v) => typeof v === 'number')).toBe(true);
  });
  it('a head asks for an achievement, the rep approves it, and pride lists it; tawjihi under 90 stays hidden', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    await env.DB.prepare('UPDATE users SET branch_id = ? WHERE id = ?').bind(B2, head.userId).run();
    const bad = await api('/change-requests', { token: head.token, body: { kind: 'achievement', payload: { personId: 'p-c1', quranHafiz: true } } });
    expect(bad.status).toBe(403); // not in their household
    const r = await api('/change-requests', { token: head.token, body: { kind: 'achievement', payload: { personId: 'p-c4', quranHafiz: true, tawjihiYear: 2025, tawjihiAvg: 97.4 } } });
    expect(r.status).toBe(201);
    const rep = await makeUser('branch_rep', { branchId: B2 });
    const d = await api(`/admin/requests/change/${r.json.id}/decide`, { token: rep.token, body: { decision: 'approve' } });
    expect(d.status).toBe(200);
    const hc = await makeUser('high_committee');
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: hc.token, body: { educationLevel: 'master', major: 'هندسة', tawjihiYear: 1993, tawjihiAvg: 85 } })).status).toBe(200);
    const m = await makeUser('member');
    const p = (await api('/pride', { token: m.token })).json;
    expect(p.hafiz.map((x: any) => x.id)).toContain('p-c4');
    expect(p.tawjihi).toEqual([expect.objectContaining({ id: 'p-c4', year: 2025, avg: 97.4 })]);
    expect(p.graduates).toEqual([expect.objectContaining({ id: 'p-f2', level: 'master', major: 'هندسة' })]);
    const person = (await api('/persons/p-c4', { token: hc.token })).json;
    expect(person.achievements).toMatchObject({ quranHafiz: true, tawjihiAvg: 97.4 });
  });
  it('validates achievement values', async () => {
    const hc = await makeUser('high_committee');
    const r = await api('/admin/persons/p-c3', { method: 'PATCH', token: hc.token, body: { tawjihiAvg: 120 } });
    expect(r.status).toBe(400); expect(r.json.fields.tawjihiAvg).toBeTruthy();
  });
});

describe('family history text', () => {
  it('is empty until an admin writes it; members and heads cannot edit', async () => {
    const m = await makeUser('member');
    expect((await api('/texts/history', { token: m.token })).json).toMatchObject({ body: '', updatedAt: null });
    for (const role of ['member', 'head'] as const) {
      const u = await makeUser(role, { branchId: B1 });
      expect((await api('/texts/history', { method: 'PUT', token: u.token, body: { body: 'نص' } })).status).toBe(403);
    }
    const hc = await makeUser('high_committee');
    expect((await api('/texts/history', { method: 'PUT', token: hc.token, body: { body: 'نص تجريبي للاختبار' } })).status).toBe(200);
    expect((await api('/texts/history', { token: m.token })).json.body).toBe('نص تجريبي للاختبار');
    expect((await api('/texts/other', { token: m.token })).status).toBe(404);
    const log = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'text.update'`).first<{ n: number }>();
    expect(log!.n).toBe(1);
  });
});

describe('family history editing by admins', () => {
  it('every admin role edits; a save over a newer version is refused; every save is kept', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 }); const oc = await makeUser('orphans_committee');
    const base = (await api('/texts/history', { token: rep.token })).json.updatedAt;
    const r1 = await api('/texts/history', { method: 'PUT', token: rep.token, body: { body: 'نسخة المندوب', baseUpdatedAt: base } });
    expect(r1.status).toBe(200);
    // the committee opened the text before the rep saved: refused, nothing lost
    const stale = await api('/texts/history', { method: 'PUT', token: oc.token, body: { body: 'نسخة اللجنة', baseUpdatedAt: base } });
    expect(stale.status).toBe(409);
    expect((await api('/texts/history', { method: 'PUT', token: oc.token, body: { body: 'نسخة اللجنة', baseUpdatedAt: r1.json.updatedAt } })).status).toBe(200);
    expect((await api('/texts/history', { token: rep.token })).json.body).toBe('نسخة اللجنة');
    const revs = await env.DB.prepare(`SELECT body FROM app_text_revisions WHERE key = 'history' ORDER BY created_at`).all<{ body: string }>();
    expect(revs.results.map((x) => x.body).slice(-2)).toEqual(['نسخة المندوب', 'نسخة اللجنة']);
  });
});

describe('displacement and needs', () => {
  const status = { governorate: 'khanyounis', area: 'المواصي', status: 'tent', needs: ['water', 'food', 'water'], note: null };
  it('head of household and own-branch rep can update; others cannot', async () => {
    const outsider = await makeUser('member');
    expect((await api('/households/h-1/status', { method: 'PUT', token: outsider.token, body: status })).status).toBe(403);
    const otherRep = await makeUser('branch_rep', { branchId: B2 });
    expect((await api('/households/h-1/status', { method: 'PUT', token: otherRep.token, body: status })).status).toBe(403);
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const ok = await api('/households/h-1/status', { method: 'PUT', token: rep.token, body: status });
    expect(ok.status).toBe(200);
    expect(ok.json.needs).toEqual(['water', 'food']);
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/households/h-2/status', { method: 'PUT', token: head.token, body: { ...status, governorate: 'gaza', status: 'home', needs: ['medicine'] } })).status).toBe(200);
  });
  it('rejects a long free-text area (no street addresses)', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const r = await api('/households/h-1/status', { method: 'PUT', token: rep.token, body: { ...status, area: 'ش'.repeat(41) } });
    expect(r.status).toBe(400); expect(r.json.fields.area).toBeTruthy();
  });
  it('dashboard: committees see all, rep sees own branch, members are refused', async () => {
    const m = await makeUser('member');
    expect((await api('/admin/needs', { token: m.token })).status).toBe(403);
    expect((await api('/households/h-1/status', { token: m.token })).status).toBe(403);
    const oc = await makeUser('orphans_committee');
    const all = (await api('/admin/needs', { token: oc.token })).json;
    expect(all.reported).toBe(2);
    expect(all.byNeed).toMatchObject({ water: 1, food: 1, medicine: 1 });
    expect(all.byGovernorate).toMatchObject({ khanyounis: 1, gaza: 1 });
    const filtered = (await api('/admin/needs?need=medicine', { token: oc.token })).json;
    expect(filtered.rows.map((r: any) => r.householdId)).toEqual(['h-2']);
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const mine = (await api('/admin/needs', { token: rep.token })).json;
    expect(mine.rows.map((r: any) => r.householdId)).toEqual(['h-1']);
  });
  it('exports needs as CSV for the high committee', async () => {
    const hc = await makeUser('high_committee');
    const r = await api('/admin/export?kind=needs', { token: hc.token });
    expect(r.status).toBe(200);
    expect(String(r.json)).toContain('خان يونس');
    expect(String(r.json)).toContain('ماء، طعام');
  });
});

describe('announcement kinds', () => {
  it('accepts birth, engagement and graduation', async () => {
    const hc = await makeUser('high_committee');
    for (const kind of ['birth', 'engagement', 'graduation']) {
      expect((await api('/announcements', { token: hc.token, body: { kind, title: 'إعلان تجريبي', body: '' } })).status).toBe(201);
    }
  });
});
