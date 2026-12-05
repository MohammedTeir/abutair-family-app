import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';

beforeAll(async () => {
  await seedRegistry();
  const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
  // An imported household headed by a widow whose husband was never registered.
  await env.DB.batch([
    s(`INSERT INTO persons (id, full_name, gender, birth_date, is_family_member) VALUES ('wd-w', 'أرملة رب أسرة', 'f', '1985-01-01', 0)`),
    s(`INSERT INTO persons (id, full_name, gender, birth_date) VALUES ('wd-k1', 'ابن الأرملة', 'm', '2014-01-01'), ('wd-k2', 'بنت الأرملة', 'f', '2016-01-01')`),
    s(`INSERT INTO households (id, branch_id, head_person_id) VALUES ('wd-h', ?, 'wd-w')`, B1),
    s(`INSERT INTO household_members (person_id, household_id, relation) VALUES ('wd-w', 'wd-h', 'head'), ('wd-k1', 'wd-h', 'child'), ('wd-k2', 'wd-h', 'child')`),
  ]);
});

describe("a widow's late husband who is not registered (D49)", () => {
  it('refuses alive, other branches and children from elsewhere', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const alive = await api('/admin/persons/wd-w/late-husband', { token: rep.token, body: { fullName: 'زوج متوفى', vitalStatus: 'alive', isFamilyMember: true } });
    expect(alive.status).toBe(400); expect(alive.json.fields.vitalStatus).toBeTruthy();
    const rep2 = await makeUser('branch_rep', { branchId: B2 });
    expect((await api('/admin/persons/wd-w/late-husband', { token: rep2.token, body: { fullName: 'زوج متوفى', vitalStatus: 'martyr', isFamilyMember: true } })).status).toBe(403);
    const foreign = await api('/admin/persons/wd-w/late-husband', { token: rep.token, body: { fullName: 'زوج متوفى', vitalStatus: 'martyr', isFamilyMember: true, childIds: ['p-c4'] } });
    expect(foreign.status).toBe(400);
    expect((await api('/admin/persons/p-c1/late-husband', { token: rep.token, body: { fullName: 'زوج متوفى', vitalStatus: 'martyr', isFamilyMember: true } })).status).toBe(400); // not a woman
  });

  it('adds him, makes her a widow and the linked children orphans in the census', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const offered = (await api('/admin/persons/wd-w/late-husband', { token: rep.token })).json.map((k: any) => k.id).sort();
    expect(offered).toEqual(['wd-k1', 'wd-k2']);
    const before = (await api('/admin/census?branchId=' + B1, { token: rep.token })).json.branches[0];
    const r = await api('/admin/persons/wd-w/late-husband', { token: rep.token, body: { fullName: 'زوج الأرملة الشهيد', vitalStatus: 'martyr', deathDate: '2024-03-01', isFamilyMember: true, childIds: ['wd-k1', 'wd-k2'] } });
    expect(r.status).toBe(201);
    const h = await env.DB.prepare('SELECT gender, vital_status, branch_id, is_family_member FROM persons WHERE id = ?').bind(r.json.id).first<Record<string, unknown>>();
    expect(h).toEqual({ gender: 'm', vital_status: 'martyr', branch_id: B1, is_family_member: 1 });
    expect((await env.DB.prepare(`SELECT father_id, mother_id FROM persons WHERE id = 'wd-k1'`).first())).toEqual({ father_id: r.json.id, mother_id: 'wd-w' });
    const after = (await api('/admin/census?branchId=' + B1, { token: rep.token })).json.branches[0];
    expect(after.widows).toBe(before.widows + 1);
    expect(after.orphans).toBe(before.orphans + 2);
    // A second late husband is refused only when a living husband exists; the children now have a father.
    const again = await api('/admin/persons/wd-w/late-husband', { token: rep.token, body: { fullName: 'آخر', vitalStatus: 'deceased', isFamilyMember: true, childIds: ['wd-k1'] } });
    expect(again.json.error).toBe('has_father');
  });
});
