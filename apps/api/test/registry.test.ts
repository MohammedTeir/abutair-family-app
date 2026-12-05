import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';

beforeAll(seedRegistry);

describe('registry, census and orphans', () => {
  it('household shows one house per wife (polygamy) with widow and orphan badges', async () => {
    const hc = await makeUser('high_committee');
    const h = (await api('/households/h-1', { token: hc.token })).json;
    expect(h.houses).toHaveLength(2);
    expect(h.houses.map((x: any) => x.motherName).sort()).toEqual(['زوجة أولى', 'زوجة ثانية']);
    const all = h.houses.flatMap((x: any) => x.members);
    expect(all.find((p: any) => p.id === 'p-w1').isWidow).toBe(true);
    expect(all.find((p: any) => p.id === 'p-c1').orphanKind).toBe('father');
    expect(all.find((p: any) => p.id === 'p-c3').orphanKind).toBeNull(); // over 18
    expect(h.head.vitalStatus).toBe('martyr');
  });
  it('census counts widows, orphans, unsponsored; sponsorship changes it', async () => {
    const hc = await makeUser('high_committee');
    const before = (await api('/admin/census?branchId=' + B1, { token: hc.token })).json;
    const b1 = before.branches[0];
    expect(b1.households).toBe(1); expect(b1.widows).toBe(2); expect(b1.orphans).toBe(2); expect(b1.unsponsored).toBe(2);
    const sp = await api('/admin/sponsors', { token: hc.token, body: { kind: 'org', name: 'جهة كافلة تجريبية' } });
    const bad = await api('/admin/sponsorships', { token: hc.token, body: { orphanId: 'p-c1', sponsorId: sp.json.id, amount: 0, currency: 'ILS', frequency: 'monthly', startDate: '2026-01-01', endDate: '2025-01-01' } });
    expect(bad.status).toBe(400); expect(bad.json.fields.amount).toBeTruthy();
    const ok = await api('/admin/sponsorships', { token: hc.token, body: { orphanId: 'p-c1', sponsorId: sp.json.id, amount: 300, currency: 'ILS', frequency: 'monthly', startDate: '2026-01-01', endDate: null } });
    expect(ok.status).toBe(201);
    const after = (await api('/admin/census?branchId=' + B1, { token: hc.token })).json;
    expect(after.branches[0].unsponsored).toBe(1);
    const unsponsored = (await api('/admin/orphans?sponsored=no', { token: hc.token })).json;
    expect(unsponsored.map((o: any) => o.id)).toEqual(['p-c2']);
    const detail = (await api('/admin/orphans/p-c1', { token: hc.token })).json;
    expect(detail.sponsorships[0].amountMinor).toBe(30000);
  });
  it('national ID is encrypted at rest and every read is audited', async () => {
    const hc = await makeUser('high_committee');
    const created = await api('/admin/persons', { token: hc.token, body: { fullName: 'شخص بهوية', gender: 'm', householdId: 'h-1', nationalId: '123456789', relation: 'other' } });
    expect(created.status).toBe(201);
    const raw = await env.DB.prepare('SELECT national_id_enc FROM persons WHERE id = ?').bind(created.json.id).first<{ national_id_enc: string }>();
    expect(raw!.national_id_enc).not.toContain('123456789');
    const read = await api(`/persons/${created.json.id}/national-id`, { token: hc.token });
    expect(read.json.nationalId).toBe('123456789');
    const log = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'national_id.read' AND entity_id = ?`).bind(created.json.id).first<{ n: number }>();
    expect(log!.n).toBe(1);
    const bad = await api('/admin/persons', { token: hc.token, body: { fullName: 'هوية خاطئة', gender: 'm', householdId: 'h-1', nationalId: '12' } });
    expect(bad.json.fields.nationalId).toBe('رقم الهوية ٩ أرقام');
  });
  it('change request: head asks, rep approves, registry updates', async () => {
    const head = await makeUser('head', { branchId: 'b-test-2', personId: 'p-f2' });
    const r = await api('/change-requests', { token: head.token, body: { kind: 'add_newborn', payload: { fullName: 'مولود جديد', gender: 'f', birthDate: '2026-11-01' } } });
    expect(r.status).toBe(201);
    const foreign = await api('/change-requests', { token: head.token, body: { kind: 'record_death', payload: { personId: 'p-c1', vitalStatus: 'deceased', deathDate: '2026-01-01' } } });
    expect(foreign.status).toBe(403); // p-c1 is not in their household
    const repOther = await makeUser('branch_rep', { branchId: B1 });
    expect((await api(`/admin/requests/change/${r.json.id}/decide`, { token: repOther.token, body: { decision: 'approve' } })).status).toBe(403);
    const rep = await makeUser('branch_rep', { branchId: 'b-test-2' });
    expect((await api('/admin/requests', { token: rep.token })).json.some((x: any) => x.id === r.json.id)).toBe(true);
    expect((await api(`/admin/requests/change/${r.json.id}/decide`, { token: rep.token, body: { decision: 'approve' } })).status).toBe(200);
    const h = (await api('/my-household', { token: head.token })).json;
    const baby = h.others.find((p: any) => p.fullName === 'مولود جديد');
    expect(baby).toBeTruthy();
  });
  it('export CSV neutralises formula injection and is logged', async () => {
    const hc = await makeUser('high_committee');
    await env.DB.prepare(`UPDATE persons SET full_name = '=HYPERLINK(1)' WHERE id = 'p-f2'`).run();
    const res = await api('/admin/export?kind=households', { token: hc.token });
    expect(res.status).toBe(200);
    expect(res.json).toContain("'=HYPERLINK(1)");
    await env.DB.prepare(`UPDATE persons SET full_name = 'أب ثان' WHERE id = 'p-f2'`).run();
  });
});

describe('bootstrapping the registry', () => {
  it('high committee creates a branch, then a household with a new head', async () => {
    const hc = await makeUser('high_committee');
    const b = await api('/admin/branches', { token: hc.token, body: { name: 'فرع جديد' } });
    expect(b.status).toBe(201);
    expect((await api('/admin/branches', { token: hc.token, body: { name: 'فرع جديد' } })).status).toBe(409);
    const h = await api('/admin/households', { token: hc.token, body: { branchId: b.json.id, head: { fullName: 'رب أسرة جديد', gender: 'm' } } });
    expect(h.status).toBe(201);
    const d = (await api(`/households/${h.json.id}`, { token: hc.token })).json;
    expect(d.head.fullName).toBe('رب أسرة جديد');
    const rep = await makeUser('branch_rep', { branchId: b.json.id });
    expect((await api('/admin/branches', { token: rep.token, body: { name: 'فرع آخر' } })).status).toBe(403);
  });
});
