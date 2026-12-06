import { Hono } from 'hono';
import {
  APP_TEXT_KEYS, appTextSchema, canEditAppTexts, canEditNeeds, canReadNeeds, householdStatusSchema,
  type AppText, type FamilyStats, type FamilyTree, type HouseholdStatus, type MemorialRow, type PrideData, type TreeNode,
} from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, nowIso, parse, today } from '../lib/http';
import { all, audit, first, run } from '../lib/db';
import { authed, active } from '../lib/auth';
import { nameKey, nameKeySql } from '../lib/names';

type NodeRow = { id: string; full_name: string; gender: 'm' | 'f'; vital_status: TreeNode['vitalStatus']; is_family_member: number; photo_id: string | null };
const NODE_COLS = 'p.id, p.full_name, p.gender, p.vital_status, p.is_family_member, p.photo_id';
const node = (r: NodeRow): TreeNode => ({ id: r.id, fullName: r.full_name, gender: r.gender, vitalStatus: r.vital_status, isFamilyMember: !!r.is_family_member, photoId: r.photo_id ?? null });

/** Head of this household? Same rule as change requests: the linked head person, or role "head" in that household. */
export async function isHeadOf(env: Env, a: { householdId?: string | null; personId: string | null; role: string }, householdId: string) {
  if (a.householdId !== householdId) return false;
  if (a.role === 'head') return true;
  const h = await first<{ head_person_id: string | null }>(env, 'SELECT head_person_id FROM households WHERE id = ?', householdId);
  return !!a.personId && h?.head_person_id === a.personId;
}

export async function readStatus(env: Env, householdId: string): Promise<HouseholdStatus | null> {
  const r = await first<{ household_id: string; governorate: string; area: string | null; status: string; needs: string; note: string | null; updated_at: string; by_name: string | null }>(env,
    `SELECT s.household_id, s.governorate, s.area, s.status, s.needs, s.note, s.updated_at, p.full_name AS by_name
     FROM household_status s LEFT JOIN users u ON u.id = s.updated_by LEFT JOIN persons p ON p.id = u.person_id WHERE s.household_id = ?`, householdId);
  if (!r) return null;
  return { householdId: r.household_id, governorate: r.governorate, area: r.area, status: r.status, needs: JSON.parse(r.needs), note: r.note, updatedAt: r.updated_at, updatedByName: r.by_name };
}

const yearsSince = (date: string, now: string) => Number(now.slice(0, 4)) - Number(date.slice(0, 4));

export const family = new Hono<AppEnv>()
  .use('*', authed, active)
  // D21: names and vital markers only; no dates, IDs or notes, so any member may browse it.
  .get('/tree/:id', async (c) => {
    const id = c.req.param('id');
    const me = await first<NodeRow & { father_id: string | null; mother_id: string | null }>(c.env, `SELECT ${NODE_COLS}, p.father_id, p.mother_id FROM persons p WHERE p.id = ?`, id);
    if (!me) throw notFound('الشخص غير موجود');
    const ancestors: TreeNode[] = [];
    let fatherId = me.father_id; const seen = new Set([id]);
    while (fatherId && ancestors.length < 10 && !seen.has(fatherId)) {
      seen.add(fatherId);
      const f = await first<NodeRow & { father_id: string | null }>(c.env, `SELECT ${NODE_COLS}, p.father_id FROM persons p WHERE p.id = ?`, fatherId);
      if (!f) break;
      ancestors.push(node(f)); fatherId = f.father_id;
    }
    const mother = me.mother_id ? await first<NodeRow>(c.env, `SELECT ${NODE_COLS} FROM persons p WHERE p.id = ?`, me.mother_id) : null;
    const spouses = await all<NodeRow & { status: 'active' | 'divorced' | 'widowed' }>(c.env,
      `SELECT ${NODE_COLS}, mr.status FROM marriages mr JOIN persons p ON p.id = CASE WHEN mr.husband_id = ? THEN mr.wife_id ELSE mr.husband_id END
       WHERE mr.husband_id = ? OR mr.wife_id = ? ORDER BY mr.start_date`, id, id, id);
    const children = await all<NodeRow>(c.env, `SELECT ${NODE_COLS} FROM persons p WHERE p.father_id = ? OR p.mother_id = ? ORDER BY p.birth_date, p.full_name`, id, id);
    const siblings = me.father_id || me.mother_id
      ? await all<NodeRow>(c.env, `SELECT ${NODE_COLS} FROM persons p WHERE p.id != ? AND (${me.father_id ? 'p.father_id = ?' : 'p.mother_id = ?'}) ORDER BY p.birth_date, p.full_name`, id, me.father_id ?? me.mother_id)
      : [];
    const tree: FamilyTree = {
      person: node(me), ancestors, mother: mother ? node(mother) : null,
      spouses: spouses.map((s) => ({ ...node(s), marriageStatus: s.status })), children: children.map(node), siblings: siblings.map(node),
    };
    return c.json(tree);
  })
  // D22: the deceased and martyrs, newest first. Paged by offset; filter by kind and name.
  .get('/memorial', async (c) => {
    const kind = c.req.query('kind'); const q = (c.req.query('q') ?? '').trim();
    const offset = Math.max(0, Math.min(10_000, Number(c.req.query('offset') ?? 0) || 0));
    const where = [`p.vital_status ${kind === 'martyr' || kind === 'deceased' ? '= ?' : "IN ('martyr','deceased')"}`];
    const params: unknown[] = kind === 'martyr' || kind === 'deceased' ? [kind] : [];
    if (q.length >= 2) { where.push(`${nameKeySql('p.full_name')} LIKE ?`); params.push(`%${nameKey(q)}%`); }
    const rows = await all<{ id: string; full_name: string; vital_status: 'deceased' | 'martyr'; death_date: string | null; branch_name: string | null; photo_id: string | null }>(c.env,
      `SELECT p.id, p.full_name, p.vital_status, p.death_date, p.photo_id, b.name AS branch_name FROM persons p
       LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
       WHERE ${where.join(' AND ')} ORDER BY p.death_date IS NULL, p.death_date DESC, p.full_name LIMIT 51 OFFSET ?`, ...params, offset);
    const items: MemorialRow[] = rows.slice(0, 50).map((r) => ({ id: r.id, fullName: r.full_name, vitalStatus: r.vital_status, deathDate: r.death_date, branchName: r.branch_name, photoId: r.photo_id ?? null }));
    return c.json({ items, nextOffset: rows.length > 50 ? offset + 50 : null });
  })
  // D22: "in this day" — death anniversaries by Gregorian month and day (dates are stored Gregorian).
  .get('/memorial/today', async (c) => {
    const t = c.req.query('date') && /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('date')!) ? c.req.query('date')! : today();
    const rows = await all<{ id: string; full_name: string; vital_status: 'deceased' | 'martyr'; death_date: string; branch_name: string | null; photo_id: string | null }>(c.env,
      `SELECT p.id, p.full_name, p.vital_status, p.death_date, p.photo_id, b.name AS branch_name FROM persons p
       LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
       WHERE p.vital_status IN ('martyr','deceased') AND substr(p.death_date, 6, 5) = ? AND p.death_date < ? ORDER BY p.death_date LIMIT 50`, t.slice(5), t.slice(0, 4) + '-01-01');
    const items: MemorialRow[] = rows.map((r) => ({ id: r.id, fullName: r.full_name, vitalStatus: r.vital_status, deathDate: r.death_date, branchName: r.branch_name, photoId: r.photo_id ?? null, years: yearsSince(r.death_date, t) }));
    return c.json(items);
  })
  // D25: aggregates only, no names. Living members are blood family linked to a household.
  .get('/stats', async (c) => {
    const cached = await c.env.CACHE.get('stats:v1', 'json');
    if (cached) return c.json(cached);
    const r = await first<FamilyStats>(c.env, `SELECT
      (SELECT COUNT(*) FROM branches WHERE is_holding = 0 AND archived_at IS NULL) AS branches,
      (SELECT COUNT(*) FROM households) AS households,
      (SELECT COUNT(*) FROM persons p JOIN household_members hm ON hm.person_id = p.id WHERE p.vital_status = 'alive' AND p.is_family_member = 1) AS members,
      (SELECT COUNT(*) FROM persons p JOIN household_members hm ON hm.person_id = p.id WHERE p.vital_status = 'alive' AND p.is_family_member = 0) AS inLaws,
      (SELECT COUNT(*) FROM persons WHERE vital_status = 'martyr') AS martyrs,
      (SELECT COUNT(*) FROM persons WHERE vital_status = 'deceased') AS deceased,
      (SELECT COUNT(*) FROM persons WHERE quran_hafiz = 1) AS hafiz,
      (SELECT COUNT(*) FROM persons WHERE education_level IS NOT NULL) AS graduates`);
    await c.env.CACHE.put('stats:v1', JSON.stringify(r), { expirationTtl: 600 });
    return c.json(r);
  })
  // D24: "فخر العائلة". Tawjihi averages are listed only from 90 up; lower ones are never shown.
  .get('/pride', async (c) => {
    const hafiz = await all<{ id: string; fullName: string; branchName: string | null }>(c.env,
      `SELECT p.id, p.full_name AS fullName, p.photo_id AS photoId, b.name AS branchName FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
       WHERE p.quran_hafiz = 1 ORDER BY p.full_name LIMIT 500`);
    const graduates = await all<PrideData['graduates'][number]>(c.env,
      `SELECT p.id, p.full_name AS fullName, p.photo_id AS photoId, b.name AS branchName, p.education_level AS level, p.major FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
       WHERE p.education_level IS NOT NULL ORDER BY CASE p.education_level WHEN 'phd' THEN 0 WHEN 'master' THEN 1 WHEN 'bachelor' THEN 2 ELSE 3 END, p.full_name LIMIT 500`);
    const tawjihi = await all<{ id: string; fullName: string; branchName: string | null; year: number; avg10: number }>(c.env,
      `SELECT p.id, p.full_name AS fullName, p.photo_id AS photoId, b.name AS branchName, p.tawjihi_year AS year, p.tawjihi_avg_x10 AS avg10 FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
       WHERE p.tawjihi_avg_x10 >= 900 AND p.tawjihi_year IS NOT NULL ORDER BY p.tawjihi_year DESC, p.tawjihi_avg_x10 DESC LIMIT 500`);
    const level = (l: string) => graduates.filter((g) => g.level === l).length;
    const data: PrideData = {
      counts: { hafiz: hafiz.length, diploma: level('diploma'), bachelor: level('bachelor'), master: level('master'), phd: level('phd'), tawjihiTop: tawjihi.length },
      hafiz, graduates, tawjihi: tawjihi.map(({ avg10, ...t }) => ({ ...t, avg: avg10 / 10 })),
    };
    return c.json(data);
  })
  // D26: long texts written by the owner through the high committee. Empty until they write it; never seeded.
  .get('/texts/:key', async (c) => {
    const key = c.req.param('key');
    if (!(APP_TEXT_KEYS as readonly string[]).includes(key)) throw notFound();
    const r = await first<{ body: string; updated_at: string; by_name: string | null }>(c.env,
      'SELECT t.body, t.updated_at, p.full_name AS by_name FROM app_texts t LEFT JOIN users u ON u.id = t.updated_by LEFT JOIN persons p ON p.id = u.person_id WHERE t.key = ?', key);
    const text: AppText = { key, body: r?.body ?? '', updatedAt: r?.updated_at ?? null, updatedByName: r?.by_name ?? null };
    return c.json(text);
  })
  .put('/texts/:key', async (c) => {
    const a = c.get('actor'); const key = c.req.param('key');
    if (!(APP_TEXT_KEYS as readonly string[]).includes(key)) throw notFound();
    if (!canEditAppTexts(a)) throw forbidden();
    const input = parse(appTextSchema, await body(c.req.raw));
    const cur = await first<{ updated_at: string }>(c.env, 'SELECT updated_at FROM app_texts WHERE key = ?', key);
    if (input.baseUpdatedAt !== undefined && (cur?.updated_at ?? null) !== input.baseUpdatedAt) {
      throw new ApiError(409, 'conflict', 'عدّل مشرف آخر النص بعد أن فتحته. انسخ تعديلك، ثم أعد فتح الصفحة.');
    }
    const at = nowIso();
    await run(c.env, 'INSERT INTO app_text_revisions (id, key, body, updated_by, created_at) VALUES (?,?,?,?,?)', crypto.randomUUID(), key, input.body, a.userId, at);
    await run(c.env, 'INSERT INTO app_texts (key, body, updated_by, updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated_by = excluded.updated_by, updated_at = excluded.updated_at', key, input.body, a.userId, at);
    await audit(c.env, a.userId, 'text.update', 'app_text', key, { length: input.body.length });
    return c.json({ ok: true, updatedAt: at });
  })
  // D23: displacement and needs, coarse area only.
  .get('/households/:id/status', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const h = await first<{ branch_id: string }>(c.env, 'SELECT branch_id FROM households WHERE id = ?', id);
    if (!h) throw notFound('الأسرة غير موجودة');
    if (a.householdId !== id && !canReadNeeds(a, h.branch_id)) throw forbidden();
    return c.json(await readStatus(c.env, id));
  })
  .put('/households/:id/status', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const h = await first<{ branch_id: string }>(c.env, 'SELECT branch_id FROM households WHERE id = ?', id);
    if (!h) throw notFound('الأسرة غير موجودة');
    if (!canEditNeeds(a, h.branch_id) && !(await isHeadOf(c.env, a, id))) throw new ApiError(403, 'forbidden', 'رب الأسرة أو مندوب الفرع فقط يحدّث الحالة');
    const input = parse(householdStatusSchema, await body(c.req.raw));
    const needs = [...new Set(input.needs)];
    await run(c.env, `INSERT INTO household_status (household_id, governorate, area, status, needs, note, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(household_id) DO UPDATE SET governorate = excluded.governorate, area = excluded.area, status = excluded.status, needs = excluded.needs, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      id, input.governorate, input.area, input.status, JSON.stringify(needs), input.note, a.userId, nowIso());
    await audit(c.env, a.userId, 'status.update', 'household', id, { governorate: input.governorate, status: input.status, needs: needs.length });
    return c.json(await readStatus(c.env, id));
  });
