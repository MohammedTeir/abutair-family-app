import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';

beforeAll(seedRegistry);

const link = (token: string, id: string, role: 'father' | 'mother', parentId: string | null) =>
  api(`/admin/persons/${id}/parents`, { method: 'PUT', token, body: { role, parentId } });
/** A fresh person, optionally placed in a seeded household (h-1 = branch 1, h-2 = branch 2). */
async function mk(id: string, name: string, gender: 'm' | 'f', birth: string | null = null, household: string | null = null, extra = '') {
  await env.DB.prepare(`INSERT INTO persons (id, full_name, gender, birth_date${extra ? ', vital_status, death_date' : ''}) VALUES (?,?,?,?${extra ? ', ' + extra : ''})`).bind(id, name, gender, birth).run();
  if (household) await env.DB.prepare(`INSERT INTO household_members (person_id, household_id, relation) VALUES (?, ?, 'other')`).bind(id, household).run();
}
const row = (id: string) => env.DB.prepare('SELECT father_id, mother_id, branch_id, is_family_member, vital_status FROM persons WHERE id = ?').bind(id).first<Record<string, string | number | null>>();

describe('parent links (D48)', () => {
  it('rep links his branch member to a parent in another branch; old and new are audited; unlink works', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    // A branch-1 child gets a branch-2 father: the parent may be anywhere in the registry.
    await mk('t1-child', 'ابن الاختبار الأول', 'm', '2000-01-01', 'h-1');
    await mk('t1-father', 'أب الاختبار الأول', 'm', '1970-01-01', 'h-2');
    const r = await link(rep.token, 't1-child', 'father', 't1-father');
    expect(r.status).toBe(200);
    expect((await row('t1-child'))!.father_id).toBe('t1-father');
    const log = await env.DB.prepare(`SELECT meta AS details FROM audit_log WHERE action = 'person.link_parent' AND entity_id = 't1-child'`).first<{ details: string }>();
    expect(JSON.parse(log!.details)).toEqual({ role: 'father', from: null, to: 't1-father' });
    expect((await link(rep.token, 't1-child', 'father', null)).status).toBe(200);
    expect((await row('t1-child'))!.father_id).toBeNull();
    const un = await env.DB.prepare(`SELECT meta AS details FROM audit_log WHERE action = 'person.unlink_parent' AND entity_id = 't1-child'`).first<{ details: string }>();
    expect(JSON.parse(un!.details)).toEqual({ role: 'father', from: 't1-father', to: null });
  });

  it('refuses a child in another branch, a wrong gender, self and a missing parent', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await link(rep.token, 'p-c4', 'father', 'p-f1')).status).toBe(403); // p-c4 is branch 2
    const g = await link(rep.token, 'p-c1', 'father', 'p-w1');
    expect(g.status).toBe(400); expect(g.json.error).toBe('parent_gender');
    expect((await link(rep.token, 'p-c1', 'mother', 'p-f2')).json.error).toBe('parent_gender');
    expect((await link(rep.token, 'p-c1', 'father', 'p-c1')).json.error).toBe('self_parent');
    expect((await link(rep.token, 'p-c1', 'father', 'nobody')).status).toBe(404);
    const member = await makeUser('member', { branchId: B1 });
    expect((await link(member.token, 'p-c1', 'father', 'p-f2')).status).toBe(403);
  });

  it('refuses a cycle through the father line and through the mother line', async () => {
    const hc = await makeUser('high_committee');
    // p-c1's father is p-f1. Making p-c1 the father of p-f1 is a loop.
    expect((await link(hc.token, 'p-f1', 'father', 'p-c1')).json.error).toBe('lineage_cycle');
    // Mother line: p-c2's mother is p-w2. Put p-c2 (female) as p-w2's mother.
    expect((await link(hc.token, 'p-w2', 'mother', 'p-c2')).json.error).toBe('lineage_cycle');
    // Two steps: grandfather G -> p-f1 -> p-c1; making p-c1 G's father loops too.
    await env.DB.prepare(`INSERT INTO persons (id, full_name, gender) VALUES ('p-g', 'جد', 'm')`).run();
    expect((await link(hc.token, 'p-f1', 'father', 'p-g')).status).toBe(200);
    expect((await link(hc.token, 'p-g', 'father', 'p-c1')).json.error).toBe('lineage_cycle');
  });

  it('refuses impossible ages and a death years before the birth', async () => {
    const hc = await makeUser('high_committee');
    await mk('t4-young', 'شاب صغير', 'm', '2006-01-01');
    const r = await link(hc.token, 'p-c1', 'father', 't4-young'); // p-c1 born 2015: 9 years apart
    expect(r.json.error).toBe('parent_age');
    await env.DB.prepare(`INSERT INTO persons (id, full_name, gender, vital_status, death_date) VALUES ('p-dead', 'متوفى قديم', 'm', 'deceased', '2000-01-01')`).run();
    expect((await link(hc.token, 'p-c1', 'father', 'p-dead')).json.error).toBe('parent_died');
  });

  it('PATCH no longer sets parents without the checks', async () => {
    const hc = await makeUser('high_committee');
    const r = await api('/admin/persons/p-c1', { method: 'PATCH', token: hc.token, body: { fatherId: 'p-c1' } });
    expect(r.status).toBe(400); expect(r.json.error).toBe('use_parents');
  });

  it('adds a missing grandfather with no household; his branch rep and the committee can edit him, another rep cannot', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const before = (await api('/admin/census?branchId=' + B1, { token: rep.token })).json.branches[0];
    const bad = await api('/admin/persons/p-f1/parents/new', { token: rep.token, body: { role: 'father', fullName: 'جد العائلة', isFamilyMember: true } });
    expect(bad.status).toBe(400); expect(bad.json.fields.vitalStatus).toBeTruthy(); // no silent "alive"
    const r = await api('/admin/persons/p-f1/parents/new', { token: rep.token, body: { role: 'father', fullName: 'جد العائلة', vitalStatus: 'deceased', isFamilyMember: true } });
    expect(r.status).toBe(201);
    const g = (await row(r.json.id))!;
    expect(g.branch_id).toBe(B1); expect(g.vital_status).toBe('deceased');
    expect((await row('p-f1'))!.father_id).toBe(r.json.id);
    expect(await env.DB.prepare('SELECT 1 FROM household_members WHERE person_id = ?').bind(r.json.id).first()).toBeNull();
    // Editable by his branch rep and the committee, not by another branch's rep.
    expect((await api(`/admin/persons/${r.json.id}`, { method: 'PATCH', token: rep.token, body: { notes: 'من كبار العائلة' } })).status).toBe(200);
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/persons/${r.json.id}`, { method: 'PATCH', token: hc.token, body: { notes: 'تعديل' } })).status).toBe(200);
    const rep2 = await makeUser('branch_rep', { branchId: B2 });
    expect((await api(`/admin/persons/${r.json.id}`, { method: 'PATCH', token: rep2.token, body: { notes: 'لا' } })).status).toBe(403);
    // Findable by search, so the next rep links to him instead of adding him twice.
    const found = (await api('/admin/parent-search?q=' + encodeURIComponent('جد العائلة') + '&gender=m', { token: rep2.token })).json;
    expect(found[0]).toMatchObject({ id: r.json.id, branchName: 'فرع أ', vitalStatus: 'deceased', birthYear: null });
    // Census of the branch counts households, not ancestors.
    const after = (await api('/admin/census?branchId=' + B1, { token: rep.token })).json.branches[0];
    expect(after).toEqual(before);
  });

  it('search filters by gender and shows the father and grandfather names', async () => {
    const hc = await makeUser('high_committee');
    await mk('t7-gf', 'جد البحث', 'm', '1930-01-01');
    await mk('t7-f', 'أب البحث', 'm', '1960-01-01', 'h-1');
    await mk('t7-son', 'سمي البحث', 'm', '1990-05-01', 'h-1');
    await mk('t7-daughter', 'سمية البحث', 'f', '1992-01-01', 'h-1');
    await env.DB.batch([env.DB.prepare(`UPDATE persons SET father_id = 't7-gf' WHERE id = 't7-f'`), env.DB.prepare(`UPDATE persons SET father_id = 't7-f' WHERE id = 't7-son'`)]);
    const men = (await api('/admin/parent-search?q=' + encodeURIComponent('سمي') + '&gender=m', { token: hc.token })).json;
    expect(men).toEqual([{ id: 't7-son', fullName: 'سمي البحث', fatherName: 'أب البحث', grandfatherName: 'جد البحث', greatGrandfatherName: null, branchName: 'فرع أ', birthYear: 1990, vitalStatus: 'alive', isFamilyMember: true }]);
    const women = (await api('/admin/parent-search?q=' + encodeURIComponent('سمي') + '&gender=f', { token: hc.token })).json;
    expect(women.map((p: any) => p.id)).toEqual(['t7-daughter']);
    const member = await makeUser('member', { branchId: B1 });
    expect((await api('/admin/parent-search?q=abc', { token: member.token })).status).toBe(403);
  });

  it('linking a dead father makes the child an orphan in the census', async () => {
    const rep = await makeUser('branch_rep', { branchId: B2 });
    const before = (await api('/admin/census?branchId=' + B2, { token: rep.token })).json.branches[0].orphans;
    // p-c4 (born 2016) has a living father p-f2. Link a martyr father instead (a correction).
    await env.DB.prepare(`INSERT INTO persons (id, full_name, gender, vital_status, death_date) VALUES ('p-mf', 'أب شهيد', 'm', 'martyr', '2024-01-01')`).run();
    expect((await link(rep.token, 'p-c4', 'father', 'p-mf')).status).toBe(200);
    const after = (await api('/admin/census?branchId=' + B2, { token: rep.token })).json.branches[0].orphans;
    expect(after).toBe(before + 1);
  });

  it('head asks to link a father (registered or only named); rep approves with the same checks', async () => {
    const head = await makeUser('head', { branchId: B2, personId: 'p-f2' });
    // Names-only search for heads.
    await mk('t9-x', 'رجل للبحث العام', 'm', '1950-01-01', 'h-1');
    const cand = (await api('/parent-candidates?q=' + encodeURIComponent('رجل للبحث العام') + '&gender=m', { token: head.token })).json;
    expect(cand).toEqual([{ id: 't9-x', fullName: 'رجل للبحث العام', fatherName: null, grandfatherName: null, greatGrandfatherName: null, branchName: 'فرع أ' }]); // no birth year, no status
    // A loop is refused at once.
    await mk('t9-son', 'ابن رب الأسرة', 'm', null, 'h-2');
    await env.DB.prepare(`UPDATE persons SET father_id = 'p-f2' WHERE id = 't9-son'`).run();
    const loop = await api('/change-requests', { token: head.token, body: { kind: 'link_parent', payload: { personId: 'p-f2', role: 'father', parentId: 't9-son' } } });
    expect(loop.json.error).toBe('lineage_cycle');
    // His own father is not registered: he names him.
    const named = await api('/change-requests', { token: head.token, body: { kind: 'link_parent', payload: { personId: 'p-f2', role: 'father', parentName: 'والد الأب الثاني', vitalStatus: 'deceased' } } });
    expect(named.status).toBe(201);
    const rep = await makeUser('branch_rep', { branchId: B2 });
    const listed = (await api('/admin/requests', { token: rep.token })).json.find((x: any) => x.id === named.json.id);
    expect(listed.title).toBe('ربط بالوالد');
    expect(listed.detail).toContain('والد الأب الثاني'); expect(listed.detail).toContain('غير مسجل');
    expect((await api(`/admin/requests/change/${named.json.id}/decide`, { token: rep.token, body: { decision: 'approve' } })).status).toBe(200);
    const f2 = (await row('p-f2'))!;
    const gp = (await row(f2.father_id as string))!;
    expect(gp).toMatchObject({ branch_id: B2, vital_status: 'deceased', is_family_member: 1 });
    const log = await env.DB.prepare(`SELECT meta FROM audit_log WHERE action = 'person.link_parent' AND entity_id = 'p-f2'`).first<{ meta: string }>();
    expect(JSON.parse(log!.meta)).toEqual({ role: 'father', from: null, to: f2.father_id });
  });

  it('an approval that would now loop is refused and the request stays pending', async () => {
    const head = await makeUser('head', { branchId: B2, personId: 'p-f2' });
    // Ask: p-c4's father is p-f1 (fine today).
    const r = await api('/change-requests', { token: head.token, body: { kind: 'link_parent', payload: { personId: 'p-c4', role: 'father', parentId: 'p-f1' } } });
    expect(r.status).toBe(201);
    // Meanwhile the committee makes p-c4 an ancestor of p-f1.
    const hc = await makeUser('high_committee');
    expect((await link(hc.token, 'p-f1', 'father', 'p-c4')).status).toBe(400); // p-c4 born 2016, p-f1 1980: age check
    await env.DB.prepare(`UPDATE persons SET father_id = 'p-c4' WHERE id = 'p-f1'`).run(); // bad data written outside the app
    const rep = await makeUser('branch_rep', { branchId: B2 });
    const d = await api(`/admin/requests/change/${r.json.id}/decide`, { token: rep.token, body: { decision: 'approve' } });
    expect(d.json.error).toBe('lineage_cycle');
    expect((await env.DB.prepare('SELECT status FROM change_requests WHERE id = ?').bind(r.json.id).first<{ status: string }>())!.status).toBe('pending');
  });
});
