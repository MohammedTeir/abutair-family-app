// D52: a married son becomes a household of his own and stops counting with his father's household.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { api, B1, B2, makeUser, seedRegistry } from './helpers';

const s = (sql: string, ...p: unknown[]) => env.DB.prepare(sql).bind(...p);
let n = 0;
async function family() {
  await seedRegistry();
  const k = `oh${++n}`;
  await env.DB.batch([
    s(`INSERT INTO persons (id, full_name, gender, birth_date) VALUES (?, 'أب', 'm', '1960-01-01'), (?, 'ابن متزوج', 'm', '1990-01-01'), (?, 'زوجة الابن', 'f', '1993-01-01'), (?, 'حفيد', 'm', '2018-01-01'), (?, 'ابن صغير', 'm', '2015-01-01')`, `${k}f`, `${k}s`, `${k}w`, `${k}g`, `${k}y`),
    s(`UPDATE persons SET father_id = ? WHERE id IN (?, ?)`, `${k}f`, `${k}s`, `${k}y`),
    s(`UPDATE persons SET father_id = ?, mother_id = ? WHERE id = ?`, `${k}s`, `${k}w`, `${k}g`),
    s(`INSERT INTO households (id, branch_id, head_person_id) VALUES (?, ?, ?)`, `${k}h`, B1, `${k}f`),
    s(`INSERT INTO household_members (person_id, household_id, relation) VALUES (?, ?, 'head'), (?, ?, 'child'), (?, ?, 'other'), (?, ?, 'other'), (?, ?, 'child')`, `${k}f`, `${k}h`, `${k}s`, `${k}h`, `${k}w`, `${k}h`, `${k}g`, `${k}h`, `${k}y`, `${k}h`),
    s(`INSERT INTO marriages (id, husband_id, wife_id, status) VALUES (?, ?, ?, 'active')`, `${k}m`, `${k}s`, `${k}w`),
  ]);
  return k;
}

describe('own household (D52)', () => {
  it('moves the son, his wife and his children; keeps the lineage; his account becomes head; audited', async () => {
    const k = await family();
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const other = await makeUser('branch_rep', { branchId: B2 });
    const son = await makeUser('member', { branchId: B1, personId: `${k}s` });
    expect((await api(`/admin/persons/${k}s/own-household`, { token: other.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/persons/${k}f/own-household`, { token: rep.token, body: {} })).status).toBe(409); // already head
    expect((await api(`/admin/persons/${k}y/own-household`, { token: rep.token, body: {} })).status).toBe(400); // under 16
    const preview = await api(`/admin/persons/${k}s/own-household`, { token: rep.token });
    expect(preview.json.wives.map((w: any) => w.id)).toEqual([`${k}w`]);
    expect(preview.json.children.map((c: any) => c.id)).toEqual([`${k}g`]);
    const r = await api(`/admin/persons/${k}s/own-household`, { token: rep.token, body: {} });
    expect(r.status).toBe(201);
    const rows = await env.DB.prepare('SELECT person_id, household_id, relation, house_id FROM household_members WHERE person_id IN (?, ?, ?, ?, ?) ORDER BY person_id').bind(`${k}f`, `${k}g`, `${k}s`, `${k}w`, `${k}y`).all<any>();
    const by = Object.fromEntries(rows.results.map((x) => [x.person_id, x]));
    expect(by[`${k}s`]).toMatchObject({ household_id: r.json.id, relation: 'head', house_id: null });
    expect(by[`${k}w`]).toMatchObject({ household_id: r.json.id, relation: 'wife' });
    expect(by[`${k}g`]).toMatchObject({ household_id: r.json.id, relation: 'child', house_id: by[`${k}w`].house_id });
    expect(by[`${k}f`].household_id).toBe(`${k}h`); expect(by[`${k}y`].household_id).toBe(`${k}h`); // the father's household keeps the rest
    expect(await env.DB.prepare('SELECT branch_id, head_person_id FROM households WHERE id = ?').bind(r.json.id).first()).toEqual({ branch_id: B1, head_person_id: `${k}s` });
    expect(await env.DB.prepare('SELECT father_id FROM persons WHERE id = ?').bind(`${k}s`).first()).toEqual({ father_id: `${k}f` });
    expect(await env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(son.userId).first()).toEqual({ role: 'head' });
    expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'household.split' AND entity_id = ?`).bind(r.json.id).first()).toEqual({ n: 1 });
    expect((await api(`/admin/persons/${k}s/own-household`, { token: rep.token, body: {} })).status).toBe(409); // now head
  });
});
