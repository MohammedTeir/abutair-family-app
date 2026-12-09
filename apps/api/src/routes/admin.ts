import { Hono } from 'hono';
import {
  canReadNeeds, kbaWeak, pregnancyActive, pregnancyOverdue, nursingActive, ageBand, AGE_BANDS, EXPORT_COLUMNS, WAR_DAMAGE_LABELS, type ExportColumn, EXPORT_COLUMN_LABELS, RECIPIENT_STATUS_LABELS, GOVERNORATE_LABELS, LIVING_STATUS_LABELS, NEED_LABELS, type NeedsSummary,
  censusScope, canReadOrphans, canEditOrphans, canEditRegistry, canDecideRequests, canSeeAudit, canExport, canManageUsers, canModerate, reportDecideSchema,
  careSchema, sponsorSchema, sponsorshipSchema, sponsorshipUpdateSchema, personCreateSchema, personUpdateSchema, householdCreateSchema,
  marriageCreateSchema, marriageUpdateSchema, parentLinkSchema, householdMoveSchema, householdMoveManySchema, AUDIT_GROUPS, ROLES, lateHusbandSchema, orphanFileSchema, type OrphanFileView, ancestorCreateSchema, type Actor, decideSchema, userUpdateSchema, isAdminRole, branchSchema, canGrantDevice, canOpenDeviceGrants, type Role,
} from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, parse, today, uid, nowIso } from '../lib/http';
import { all, first, run, audit, stmt, auditStmt } from '../lib/db';
import { removeMedia } from '../lib/media';
import { authed, active } from '../lib/auth';
import { computeCensus, listOrphans, invalidateCensus } from '../lib/registry';
import { encryptField, decryptField } from '../lib/crypto';
import { pushToUsers } from '../lib/push';
import { FAMILY_CHANNEL_ID } from './auth';
import { branchOfPerson, checkParentLink, searchParents, PARENT_COL, type ParentRole } from '../lib/lineage';
import { nameKey, nameKeySql } from '../lib/names';

const GRANT_MINUTES = 30;

const maxAge = (env: Env) => Number(env.ORPHAN_MAX_AGE || 18);

/** The high committee edits anyone; a rep edits people of his branch, including household-less ancestors his branch added (D48). */
const canEditPerson = (a: Actor, branchId: string | null) => a.role === 'high_committee' || (!!branchId && canEditRegistry(a, branchId));

/** D52: who leaves with a person who forms a household of their own: living wives in an active marriage and their own children, from the same household only.
 * A mother's children with the head of the household she leaves stay with him. */
async function ownHouseholdMovers(env: Env, id: string) {
  const wives = await all<{ id: string; fullName: string }>(env, `SELECT p.id, p.full_name AS fullName FROM marriages mr JOIN persons p ON p.id = mr.wife_id JOIN household_members hm ON hm.person_id = p.id
    WHERE mr.husband_id = ? AND mr.status = 'active' AND p.vital_status = 'alive' AND hm.household_id = (SELECT household_id FROM household_members WHERE person_id = ?) AND hm.relation <> 'head'`, id, id);
  const children = await all<{ id: string; fullName: string; motherId: string | null }>(env, `SELECT p.id, p.full_name AS fullName, p.mother_id AS motherId FROM persons p JOIN household_members hm ON hm.person_id = p.id
    WHERE (p.father_id = ? OR (p.mother_id = ? AND p.father_id IS NOT (SELECT h.head_person_id FROM households h JOIN household_members x ON x.household_id = h.id WHERE x.person_id = ?)))
      AND hm.household_id = (SELECT household_id FROM household_members WHERE person_id = ?) AND hm.relation <> 'head' ORDER BY p.birth_date`, id, id, id, id);
  return { wives, children };
}

/** D48: what a head's link request means, in names, so the rep can check it before approving. */
async function linkParentDetail(env: Env, p: { personId: string; role: ParentRole; parentId: string | null; parentName: string | null; vitalStatus: string | null }) {
  const child = await first<{ full_name: string }>(env, 'SELECT full_name FROM persons WHERE id = ?', p.personId);
  const who = p.role === 'father' ? 'الأب' : 'الأم';
  if (!p.parentId) {
    const v = p.vitalStatus === 'martyr' ? (p.role === 'father' ? 'شهيد' : 'شهيدة') : p.vitalStatus === 'deceased' ? (p.role === 'father' ? 'متوفى' : 'متوفاة') : 'على قيد الحياة';
    return `${child?.full_name ?? '—'} · ${who}: ${p.parentName} (غير مسجل، سيُضاف · ${v}). ابحث عنه في السجل قبل الموافقة كي لا يتكرر`;
  }
  const par = await first<{ full_name: string; father_name: string | null; branch_name: string | null; birth_date: string | null }>(env,
    `SELECT p.full_name, f.full_name AS father_name, b.name AS branch_name, p.birth_date FROM persons p LEFT JOIN persons f ON f.id = p.father_id
     LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id) WHERE p.id = ?`, p.parentId);
  if (!par) return `${child?.full_name ?? '—'} · ${who}: لم يعد في السجل`;
  return [`${child?.full_name ?? '—'} · ${who}: ${par.full_name}`, par.father_name ? `${p.role === 'father' ? 'ابن' : 'بنت'} ${par.father_name}` : null, par.branch_name, par.birth_date ? `مواليد ${par.birth_date.slice(0, 4)}` : null].filter(Boolean).join(' · ');
}

/** One link change: checks, the update and an audit row with the old and new parent. */
async function parentLinkStatements(env: Env, actorId: string | null, childId: string, role: ParentRole, parentId: string | null) {
  await checkParentLink(env, childId, role, parentId);
  const col = PARENT_COL[role];
  const old = await first<Record<string, string | null>>(env, `SELECT ${col} AS v FROM persons WHERE id = ?`, childId);
  return [
    stmt(env, `UPDATE persons SET ${col} = ?, updated_at = ? WHERE id = ?`, parentId, nowIso(), childId),
    auditStmt(env, actorId, parentId ? 'person.link_parent' : 'person.unlink_parent', 'person', childId, { role, from: old?.v ?? null, to: parentId }),
  ];
}
async function branchOfHousehold(env: Env, householdId: string) {
  const r = await first<{ branch_id: string }>(env, 'SELECT branch_id FROM households WHERE id = ?', householdId);
  if (!r) throw notFound('الأسرة غير موجودة');
  return r.branch_id;
}
const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Applies an approved change request. Returns the statements to run in one batch. */
/** Achievement fields → SQL. tawjihiAvg is stored ×10 as an integer (97.4 → 974). */
function achievementSets(p: Record<string, unknown>) {
  const cols: string[] = []; const vals: unknown[] = [];
  if (p.educationLevel !== undefined) { cols.push('education_level = ?'); vals.push(p.educationLevel); }
  if (p.major !== undefined) { cols.push('major = ?'); vals.push(p.major || null); }
  if (p.quranHafiz !== undefined) { cols.push('quran_hafiz = ?'); vals.push(p.quranHafiz ? 1 : 0); }
  if (p.tawjihiYear !== undefined) { cols.push('tawjihi_year = ?'); vals.push(p.tawjihiYear); }
  if (p.tawjihiAvg !== undefined) { cols.push('tawjihi_avg_x10 = ?'); vals.push(p.tawjihiAvg == null ? null : Math.round(Number(p.tawjihiAvg) * 10)); }
  return { cols, vals };
}

async function applyChange(env: Env, req: { household_id: string; kind: string; payload: string }, actorId: string) {
  const p = JSON.parse(req.payload);
  const h = await first<{ head_person_id: string | null }>(env, 'SELECT head_person_id FROM households WHERE id = ?', req.household_id);
  const headId = h?.head_person_id ?? null;
  const st: D1PreparedStatement[] = [];
  switch (req.kind) {
    case 'add_newborn': {
      const id = uid();
      const head = headId ? await first<{ gender: string }>(env, 'SELECT gender FROM persons WHERE id = ?', headId) : null;
      const fatherId = head?.gender === 'm' ? headId : null;
      const house = p.motherId ? await first<{ id: string }>(env, 'SELECT id FROM houses WHERE household_id = ? AND mother_person_id = ?', req.household_id, p.motherId) : null;
      st.push(stmt(env, 'INSERT INTO persons (id, full_name, gender, birth_date, father_id, mother_id) VALUES (?,?,?,?,?,?)', id, p.fullName, p.gender, p.birthDate, fatherId, p.motherId));
      st.push(stmt(env, `INSERT INTO household_members (person_id, household_id, house_id, relation) VALUES (?,?,?,'child')`, id, req.household_id, house?.id ?? null));
      break;
    }
    case 'record_death': {
      st.push(stmt(env, 'UPDATE persons SET vital_status = ?, death_date = ?, updated_at = ? WHERE id = ?', p.vitalStatus, p.deathDate, nowIso(), p.personId));
      st.push(stmt(env, `UPDATE marriages SET status = 'widowed', end_date = ? WHERE husband_id = ? AND status = 'active'`, p.deathDate, p.personId));
      break;
    }
    case 'marriage': {
      if (!headId) throw new ApiError(400, 'no_head', 'لا يوجد رب أسرة');
      const wifeId = p.wifePersonId ?? uid();
      if (!p.wifePersonId) st.push(stmt(env, `INSERT INTO persons (id, full_name, gender, is_family_member) VALUES (?, ?, 'f', 0)`, wifeId, p.wifeName));
      const houseId = uid();
      st.push(stmt(env, 'INSERT INTO marriages (id, husband_id, wife_id, start_date) VALUES (?,?,?,?)', uid(), headId, wifeId, p.startDate));
      st.push(stmt(env, 'INSERT INTO houses (id, household_id, mother_person_id) VALUES (?,?,?)', houseId, req.household_id, wifeId));
      st.push(stmt(env, `INSERT INTO household_members (person_id, household_id, house_id, relation) VALUES (?,?,?,'wife') ON CONFLICT(person_id) DO UPDATE SET household_id = excluded.household_id, house_id = excluded.house_id, relation = 'wife'`, wifeId, req.household_id, houseId));
      break;
    }
    case 'divorce':
      st.push(stmt(env, `UPDATE marriages SET status = 'divorced', end_date = ? WHERE id = ?`, p.endDate, p.marriageId));
      break;
    case 'edit_person': {
      if (p.fullName) st.push(stmt(env, 'UPDATE persons SET full_name = ?, updated_at = ? WHERE id = ?', p.fullName, nowIso(), p.personId));
      if (p.birthDate) st.push(stmt(env, 'UPDATE persons SET birth_date = ?, updated_at = ? WHERE id = ?', p.birthDate, nowIso(), p.personId));
      break;
    }
    case 'achievement': {
      const sets = achievementSets(p);
      if (sets.cols.length) st.push(stmt(env, `UPDATE persons SET ${sets.cols.join(', ')}, updated_at = ? WHERE id = ?`, ...sets.vals, nowIso(), p.personId));
      break;
    }
    case 'link_parent': {
      // Same checks as a rep's own link (D48). A failed check throws before anything runs, so the request stays pending.
      let parentId: string | null = p.parentId;
      if (!parentId) {
        const child = await first<{ is_family_member: number }>(env, 'SELECT is_family_member FROM persons WHERE id = ?', p.personId);
        if (!child) throw notFound('الشخص غير موجود');
        parentId = uid();
        const branchId = await branchOfHousehold(env, req.household_id);
        // A named father shares the child's family flag; a named mother is recorded as from outside the family until a rep says otherwise.
        st.push(stmt(env, 'INSERT INTO persons (id, full_name, gender, vital_status, is_family_member, branch_id) VALUES (?,?,?,?,?,?)',
          parentId, p.parentName, p.role === 'father' ? 'm' : 'f', p.vitalStatus, p.role === 'father' ? child.is_family_member : 0, branchId));
        const old = await first<{ v: string | null }>(env, `SELECT ${PARENT_COL[p.role as ParentRole]} AS v FROM persons WHERE id = ?`, p.personId);
        st.push(stmt(env, `UPDATE persons SET ${PARENT_COL[p.role as ParentRole]} = ?, updated_at = ? WHERE id = ?`, parentId, nowIso(), p.personId));
        st.push(auditStmt(env, actorId, 'person.create', 'person', parentId, { ancestorOf: p.personId }));
        st.push(auditStmt(env, actorId, 'person.link_parent', 'person', p.personId, { role: p.role, from: old?.v ?? null, to: parentId }));
      } else {
        st.push(...(await parentLinkStatements(env, actorId, p.personId, p.role, parentId)));
      }
      break;
    }
    default: throw new ApiError(400, 'unknown_kind', 'نوع طلب غير معروف');
  }
  return st;
}

/** D49: a household changes branch. Members' accounts and the household-less relatives linked to it follow; audited from → to. */
/** Move households from one branch to another (D49, set-based since D77 so a whole selection moves in one batch). */
function moveHouseholdsStmts(env: AppEnv['Bindings'], ids: string[], from: string | null, branchId: string, actorId: string, meta: Record<string, unknown> = {}) {
  const list = JSON.stringify(ids);
  const inList = 'IN (SELECT value FROM json_each(?))';
  return [
    stmt(env, `UPDATE households SET branch_id = ? WHERE id ${inList}`, branchId, list),
    // Members' accounts follow; committee and rep accounts keep their own branch.
    stmt(env, `UPDATE users SET branch_id = ? WHERE role IN ('member','head') AND person_id IN (SELECT person_id FROM household_members WHERE household_id ${inList})`, branchId, list),
    // Household-less people added from these households (ancestors up both lines, and spouses such as a widow's late husband) follow too,
    // so the new branch's rep can edit them (D48).
    stmt(env, `WITH RECURSIVE up(id, depth) AS (
        SELECT person_id, 0 FROM household_members WHERE household_id ${inList}
        UNION SELECT CASE k.n WHEN 1 THEN p.father_id ELSE p.mother_id END, up.depth + 1 FROM up JOIN persons p ON p.id = up.id JOIN (SELECT 1 AS n UNION ALL SELECT 2) k
        WHERE up.depth < 40 AND (CASE k.n WHEN 1 THEN p.father_id ELSE p.mother_id END) IS NOT NULL
      ), linked AS (
        SELECT id FROM up
        UNION SELECT CASE WHEN mr.husband_id = hm.person_id THEN mr.wife_id ELSE mr.husband_id END FROM marriages mr JOIN household_members hm ON hm.person_id IN (mr.husband_id, mr.wife_id) WHERE hm.household_id ${inList}
      )
      UPDATE persons SET branch_id = ? WHERE branch_id = ? AND id IN (SELECT id FROM linked) AND id NOT IN (SELECT person_id FROM household_members)`, list, list, branchId, from),
    // One audit row per household, as before.
    stmt(env, `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, meta) SELECT lower(hex(randomblob(16))), ?, 'household.move', 'household', value, ? FROM json_each(?)`,
      actorId, JSON.stringify({ from, to: branchId, ...meta }), list),
  ];
}

/** D77: a branch that can take households, accounts, requests or posts: it exists and is not archived. */
async function liveBranch(env: AppEnv['Bindings'], id: string) {
  const b = await first<{ archived_at: string | null; is_holding: number }>(env, 'SELECT archived_at, is_holding FROM branches WHERE id = ?', id);
  if (!b) throw notFound('الفرع غير موجود');
  if (b.archived_at) throw new ApiError(400, 'branch_archived', 'هذا الفرع مؤرشف. أعده من الفروع المؤرشفة أولًا');
  return b;
}

export const admin = new Hono<AppEnv>()
  .use('*', authed, active)
  .use('*', async (c, next) => { if (!isAdminRole(c.get('actor').role)) throw forbidden(); await next(); })

  // ---------- census ----------
  .get('/census', async (c) => {
    const a = c.get('actor'); const scope = censusScope(a);
    if (!scope) throw forbidden();
    const branchId = scope === 'branch' ? a.branchId! : c.req.query('branchId') || undefined;
    const key = branchId ? `census:${branchId}` : 'census:all';
    const cached = await c.env.CACHE.get(key, 'json');
    if (cached) return c.json(cached);
    const data = { scope: branchId ? 'branch' : 'all', ...(await computeCensus(c.env, today(), maxAge(c.env), branchId)) };
    await c.env.CACHE.put(key, JSON.stringify(data), { expirationTtl: 300 });
    return c.json(data);
  })

  // ---------- orphans ----------
  .get('/orphans', async (c) => {
    const a = c.get('actor');
    if (!canReadOrphans(a, a.branchId)) throw forbidden();
    const branchId = a.role === 'branch_rep' ? a.branchId! : c.req.query('branchId') || undefined;
    let rows = await listOrphans(c.env, today(), maxAge(c.env), branchId);
    const s = c.req.query('sponsored');
    if (s === 'yes') rows = rows.filter((r) => r.sponsored);
    if (s === 'no') rows = rows.filter((r) => !r.sponsored);
    const q = (c.req.query('q') ?? '').trim();
    if (q) rows = rows.filter((r) => r.fullName.includes(q));
    return c.json(rows.map(({ birthDate: _b, householdId: _h, branchId: _br, ...r }) => r));
  })
  .get('/orphans/:id', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const branchId = await branchOfPerson(c.env, id);
    if (!canReadOrphans(a, branchId)) throw forbidden();
    const o = (await listOrphans(c.env, today(), maxAge(c.env), branchId ?? undefined)).find((x) => x.id === id);
    if (!o) throw notFound('ليس يتيمًا حسب السجل');
    const care = await first<Record<string, string | null>>(c.env, 'SELECT provider_person_id AS providerPersonId, provider_name AS providerName, provider_relation AS providerRelation, notes FROM orphan_care WHERE person_id = ?', id);
    const sponsorships = await all(c.env, `SELECT s.id, s.sponsor_id AS sponsorId, sp.name AS sponsorName, sp.kind AS sponsorKind, s.amount_minor AS amountMinor, s.currency, s.frequency, s.start_date AS startDate, s.end_date AS endDate, s.status
      FROM sponsorships s JOIN sponsors sp ON sp.id = s.sponsor_id WHERE s.orphan_id = ? ORDER BY s.start_date DESC`, id);
    await audit(c.env, a.userId, 'orphan.view', 'person', id);
    const { branchId: _b, ...rest } = o;
    return c.json({ ...rest, care, sponsorships });
  })
  .put('/orphans/:id/care', async (c) => {
    const a = c.get('actor'); if (!canEditOrphans(a)) throw forbidden();
    const input = parse(careSchema, await body(c.req.raw)); const id = c.req.param('id');
    if (!(await first(c.env, 'SELECT 1 FROM persons WHERE id = ?', id))) throw notFound();
    await c.env.DB.batch([
      stmt(c.env, `INSERT INTO orphan_care (person_id, provider_person_id, provider_name, provider_relation, notes, updated_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(person_id) DO UPDATE SET provider_person_id = excluded.provider_person_id, provider_name = excluded.provider_name, provider_relation = excluded.provider_relation, notes = excluded.notes, updated_at = excluded.updated_at`,
        id, input.providerPersonId, input.providerName, input.providerRelation, input.notes, nowIso()),
      auditStmt(c.env, a.userId, 'orphan.care.update', 'person', id),
    ]);
    return c.json({ ok: true });
  })

  // ---------- orphan file (D49): committees only; the branch rep never sees it ----------
  .get('/orphans/:id/file', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditOrphans(a)) throw forbidden();
    const person = await first<{ gender: 'm' | 'f' }>(c.env, 'SELECT gender FROM persons WHERE id = ?', id);
    if (!person) throw notFound();
    const f = await first<Record<string, string | number | null>>(c.env, 'SELECT * FROM orphan_file WHERE person_id = ?', id);
    await audit(c.env, a.userId, 'orphan.file.view', 'person', id);
    const view: OrphanFileView = {
      payMethod: (f?.pay_method as OrphanFileView['payMethod']) ?? null, payInstitution: (f?.pay_institution as string) ?? null, accountHolder: (f?.account_holder as string) ?? null,
      guardianPhone: (f?.guardian_phone as string) ?? null, guardianPhone2: (f?.guardian_phone2 as string) ?? null,
      hasAccount: !!f?.account_enc, hasGuardianNationalId: !!f?.guardian_national_id_enc, hasAddress: !!(f?.address_current_enc || f?.address_origin_enc),
      needsReview: !!f?.needs_review, updatedAt: (f?.updated_at as string) ?? null,
      gender: person.gender,
      photoId: (await first<{ id: string }>(c.env, `SELECT id FROM media WHERE kind = 'orphan' AND ref_id = ? AND deleted_at IS NULL`, id))?.id ?? null,
    };
    return c.json(view);
  })
  .get('/orphans/:id/file/reveal', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditOrphans(a)) throw forbidden();
    const f = await first<{ account_enc: string | null; guardian_national_id_enc: string | null; address_current_enc: string | null; address_origin_enc: string | null }>(c.env,
      'SELECT account_enc, guardian_national_id_enc, address_current_enc, address_origin_enc FROM orphan_file WHERE person_id = ?', id);
    if (!f) throw notFound('لا ملف لهذا اليتيم');
    await audit(c.env, a.userId, 'orphan.file.reveal', 'person', id);
    c.header('cache-control', 'no-store');
    const dec = (v: string | null) => (v ? decryptField(v, c.env.ID_ENC_KEY) : Promise.resolve(null));
    const [account, guardianNationalId, addressCurrent, addressOrigin] = await Promise.all([dec(f.account_enc), dec(f.guardian_national_id_enc), dec(f.address_current_enc), dec(f.address_origin_enc)]);
    return c.json({ account, guardianNationalId, addressCurrent, addressOrigin });
  })
  .put('/orphans/:id/file', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditOrphans(a)) throw forbidden();
    const input = parse(orphanFileSchema, await body(c.req.raw));
    if (!(await first(c.env, 'SELECT 1 FROM persons WHERE id = ?', id))) throw notFound();
    const enc = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : encryptField(v, c.env.ID_ENC_KEY));
    // Only the fields sent are written; secrets are encrypted before they reach the database.
    const cols: Record<string, unknown> = {
      pay_method: input.payMethod, pay_institution: input.payInstitution, account_holder: input.accountHolder,
      guardian_phone: input.guardianPhone, guardian_phone2: input.guardianPhone2,
      account_enc: await enc(input.account?.replace(/[ -]/g, '')), guardian_national_id_enc: await enc(input.guardianNationalId),
      address_current_enc: await enc(input.addressCurrent), address_origin_enc: await enc(input.addressOrigin),
      needs_review: input.needsReview === undefined ? undefined : input.needsReview ? 1 : 0,
    };
    const set = Object.entries(cols).filter(([, v]) => v !== undefined);
    const names = set.map(([k]) => k);
    await c.env.DB.batch([
      stmt(c.env, `INSERT INTO orphan_file (person_id, updated_by, updated_at${names.map((n) => `, ${n}`).join('')}) VALUES (?, ?, ?${names.map(() => ', ?').join('')})
        ON CONFLICT(person_id) DO UPDATE SET updated_by = excluded.updated_by, updated_at = excluded.updated_at${names.map((n) => `, ${n} = excluded.${n}`).join('')}`,
        id, a.userId, nowIso(), ...set.map(([, v]) => v)),
      // The audit names the fields changed, never their values.
      auditStmt(c.env, a.userId, 'orphan.file.update', 'person', id, { fields: Object.keys(input) }),
    ]);
    return c.json({ ok: true });
  })

  // ---------- sponsors & sponsorships ----------
  .get('/sponsors', async (c) => {
    if (!canEditOrphans(c.get('actor'))) throw forbidden();
    return c.json(await all(c.env, `SELECT s.id, s.kind, s.name, s.contact, (SELECT COUNT(*) FROM sponsorships x WHERE x.sponsor_id = s.id AND x.status = 'active') AS activeCount FROM sponsors s ORDER BY s.name`));
  })
  .post('/sponsors', async (c) => {
    const a = c.get('actor'); if (!canEditOrphans(a)) throw forbidden();
    const input = parse(sponsorSchema, await body(c.req.raw)); const id = uid();
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO sponsors (id, kind, name, contact, notes) VALUES (?,?,?,?,?)', id, input.kind, input.name, input.contact, input.notes),
      auditStmt(c.env, a.userId, 'sponsor.create', 'sponsor', id),
    ]);
    return c.json({ id }, 201);
  })
  .post('/sponsorships', async (c) => {
    const a = c.get('actor'); if (!canEditOrphans(a)) throw forbidden();
    const input = parse(sponsorshipSchema, await body(c.req.raw));
    if (!(await first(c.env, 'SELECT 1 FROM sponsors WHERE id = ?', input.sponsorId))) throw new ApiError(400, 'validation', 'اختر الكافل', { sponsorId: 'اختر الكافل' });
    if (!(await first(c.env, 'SELECT 1 FROM persons WHERE id = ?', input.orphanId))) throw notFound();
    const id = uid();
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO sponsorships (id, orphan_id, sponsor_id, amount_minor, currency, frequency, start_date, end_date) VALUES (?,?,?,?,?,?,?,?)',
        id, input.orphanId, input.sponsorId, Math.round(input.amount * 100), input.currency, input.frequency, input.startDate, input.endDate),
      auditStmt(c.env, a.userId, 'sponsorship.create', 'sponsorship', id, { orphanId: input.orphanId }),
    ]);
    await invalidateCensus(c.env, await branchOfPerson(c.env, input.orphanId));
    return c.json({ id }, 201);
  })
  .patch('/sponsorships/:id', async (c) => {
    const a = c.get('actor'); if (!canEditOrphans(a)) throw forbidden();
    const input = parse(sponsorshipUpdateSchema, await body(c.req.raw)); const id = c.req.param('id');
    const s = await first<{ orphan_id: string }>(c.env, 'SELECT orphan_id FROM sponsorships WHERE id = ?', id);
    if (!s) throw notFound();
    if (input.status) await run(c.env, 'UPDATE sponsorships SET status = ? WHERE id = ?', input.status, id);
    if (input.endDate !== undefined) await run(c.env, 'UPDATE sponsorships SET end_date = ? WHERE id = ?', input.endDate, id);
    await audit(c.env, a.userId, 'sponsorship.update', 'sponsorship', id, input);
    await invalidateCensus(c.env, await branchOfPerson(c.env, s.orphan_id));
    return c.json({ ok: true });
  })

  // ---------- registry edits ----------
  .post('/branches', async (c) => {
    const a = c.get('actor'); if (a.role !== 'high_committee') throw forbidden();
    const { name } = parse(branchSchema, await body(c.req.raw));
    if (await first(c.env, 'SELECT 1 FROM branches WHERE name = ?', name)) throw new ApiError(409, 'validation', 'يوجد فرع بهذا الاسم', { name: 'يوجد فرع بهذا الاسم' });
    const id = uid();
    await c.env.DB.batch([stmt(c.env, 'INSERT INTO branches (id, name) VALUES (?, ?)', id, name), auditStmt(c.env, a.userId, 'branch.create', 'branch', id)]);
    await invalidateCensus(c.env, null);
    return c.json({ id }, 201);
  })
  // D77: rename, archive and restore a branch. High committee only. Archiving replaces deleting: past announcements,
  // campaigns and requests keep pointing at the branch and keep its name.
  .patch('/branches/:id', async (c) => {
    const a = c.get('actor'); if (a.role !== 'high_committee') throw forbidden();
    const id = c.req.param('id'); const { name } = parse(branchSchema, await body(c.req.raw));
    const b = await first<{ name: string; is_holding: number }>(c.env, 'SELECT name, is_holding FROM branches WHERE id = ?', id);
    if (!b) throw notFound('الفرع غير موجود');
    if (b.is_holding) throw new ApiError(400, 'holding_branch', 'هذا فرع العائلات التي لم يُحدَّد فرعها، ولا يُغيَّر اسمه');
    if (b.name === name) return c.json({ ok: true });
    if (await first(c.env, 'SELECT 1 FROM branches WHERE name = ? AND id <> ?', name, id)) throw new ApiError(409, 'validation', 'يوجد فرع بهذا الاسم', { name: 'يوجد فرع بهذا الاسم' });
    await c.env.DB.batch([stmt(c.env, 'UPDATE branches SET name = ? WHERE id = ?', name, id), auditStmt(c.env, a.userId, 'branch.rename', 'branch', id, { from: b.name, to: name })]);
    await invalidateCensus(c.env, id);
    return c.json({ ok: true });
  })
  .post('/branches/:id/archive', async (c) => {
    const a = c.get('actor'); if (a.role !== 'high_committee') throw forbidden();
    const id = c.req.param('id');
    const b = await liveBranch(c.env, id);
    if (b.is_holding) throw new ApiError(400, 'holding_branch', 'فرع العائلات التي لم يُحدَّد فرعها لا يُؤرشف');
    const n = await first<{ households: number; staff: number; pending: number }>(c.env, `SELECT
      (SELECT COUNT(*) FROM households WHERE branch_id = ?1) AS households,
      (SELECT COUNT(*) FROM users WHERE branch_id = ?1 AND deleted_at IS NULL) AS staff,
      (SELECT COUNT(*) FROM join_requests WHERE branch_id = ?1 AND status = 'pending') AS pending`, id);
    const left = [n!.households ? `${n!.households} أسرة` : '', n!.staff ? `${n!.staff} حساب مرتبط بالفرع` : '', n!.pending ? `${n!.pending} طلب انضمام معلق` : ''].filter(Boolean);
    if (left.length) throw new ApiError(409, 'branch_not_empty', `لا يُؤرشف الفرع وفيه: ${left.join('، ')}. انقلها أو قرّر فيها أولًا`, { households: String(n!.households), staff: String(n!.staff), pending: String(n!.pending) });
    await c.env.DB.batch([stmt(c.env, 'UPDATE branches SET archived_at = ? WHERE id = ?', nowIso(), id), auditStmt(c.env, a.userId, 'branch.archive', 'branch', id)]);
    await invalidateCensus(c.env, id);
    return c.json({ ok: true });
  })
  .post('/branches/:id/restore', async (c) => {
    const a = c.get('actor'); if (a.role !== 'high_committee') throw forbidden();
    const id = c.req.param('id');
    if (!(await first(c.env, 'SELECT 1 FROM branches WHERE id = ? AND archived_at IS NOT NULL', id))) throw notFound('الفرع غير موجود');
    await c.env.DB.batch([stmt(c.env, 'UPDATE branches SET archived_at = NULL WHERE id = ?', id), auditStmt(c.env, a.userId, 'branch.restore', 'branch', id)]);
    await invalidateCensus(c.env, id);
    return c.json({ ok: true });
  })
  .get('/branches/archived', async (c) => {
    if (c.get('actor').role !== 'high_committee') throw forbidden();
    return c.json(await all(c.env, 'SELECT id, name, archived_at AS archivedAt FROM branches WHERE archived_at IS NOT NULL ORDER BY name'));
  })
  .post('/households', async (c) => {
    const a = c.get('actor'); const input = parse(householdCreateSchema, await body(c.req.raw));
    if (!canEditRegistry(a, input.branchId)) throw forbidden();
    await liveBranch(c.env, input.branchId);
    const id = uid();
    const headId = input.headPersonId ?? uid();
    const batch: D1PreparedStatement[] = [];
    if (input.headPersonId) {
      if (!(await first(c.env, 'SELECT 1 FROM persons WHERE id = ?', input.headPersonId))) throw notFound('الشخص غير موجود');
    } else {
      batch.push(stmt(c.env, 'INSERT INTO persons (id, full_name, gender, birth_date) VALUES (?,?,?,?)', headId, input.head!.fullName, input.head!.gender, input.head!.birthDate));
    }
    batch.push(
      stmt(c.env, 'INSERT INTO households (id, branch_id, head_person_id) VALUES (?,?,?)', id, input.branchId, headId),
      stmt(c.env, `INSERT INTO household_members (person_id, household_id, relation) VALUES (?, ?, 'head') ON CONFLICT(person_id) DO UPDATE SET household_id = excluded.household_id, house_id = NULL, relation = 'head'`, headId, id),
      auditStmt(c.env, a.userId, 'household.create', 'household', id),
    );
    await c.env.DB.batch(batch);
    await invalidateCensus(c.env, input.branchId);
    return c.json({ id, headPersonId: headId }, 201);
  })
  // D49: move a household to another branch (the families imported without one, or a correction). High committee only.
  .patch('/households/:id/branch', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (a.role !== 'high_committee') throw forbidden();
    const { branchId } = parse(householdMoveSchema, await body(c.req.raw));
    const from = await branchOfHousehold(c.env, id);
    await liveBranch(c.env, branchId);
    if (from === branchId) return c.json({ ok: true });
    await c.env.DB.batch(moveHouseholdsStmts(c.env, [id], from, branchId, a.userId));
    await Promise.all([invalidateCensus(c.env, from), invalidateCensus(c.env, branchId)]);
    return c.json({ ok: true });
  })
  // D77: move a selection of households (from the branch screen) in one batch. High committee only.
  .post('/households/move', async (c) => {
    const a = c.get('actor'); if (a.role !== 'high_committee') throw forbidden();
    const { ids, branchId } = parse(householdMoveManySchema, await body(c.req.raw));
    await liveBranch(c.env, branchId);
    const unique = [...new Set(ids)];
    const rows = await all<{ id: string; branch_id: string }>(c.env, 'SELECT id, branch_id FROM households WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(unique));
    if (rows.length !== unique.length) throw notFound('بعض الأسر غير موجودة. حدّث القائمة وأعد المحاولة');
    const byFrom = new Map<string, string[]>();
    for (const r of rows) if (r.branch_id !== branchId) byFrom.set(r.branch_id, [...(byFrom.get(r.branch_id) ?? []), r.id]);
    if (!byFrom.size) return c.json({ moved: 0 });
    await c.env.DB.batch([...byFrom].flatMap(([from, list]) => moveHouseholdsStmts(c.env, list, from, branchId, a.userId, { bulk: unique.length })));
    await Promise.all([branchId, ...byFrom.keys()].map((b) => invalidateCensus(c.env, b)));
    return c.json({ moved: [...byFrom.values()].reduce((n, l) => n + l.length, 0) });
  })
  .post('/persons', async (c) => {
    const a = c.get('actor'); const input = parse(personCreateSchema, await body(c.req.raw));
    if (!input.householdId) throw new ApiError(400, 'validation', 'اختر الأسرة', { householdId: 'اختر الأسرة' });
    const branchId = await branchOfHousehold(c.env, input.householdId);
    if (!canEditRegistry(a, branchId)) throw forbidden();
    await checkParentLink(c.env, null, 'father', input.fatherId, input.birthDate);
    await checkParentLink(c.env, null, 'mother', input.motherId, input.birthDate);
    const id = uid();
    const enc = input.nationalId ? await encryptField(input.nationalId, c.env.ID_ENC_KEY) : null;
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO persons (id, full_name, gender, birth_date, father_id, mother_id, is_family_member, vital_status, death_date, national_id_enc, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        id, input.fullName, input.gender, input.birthDate, input.fatherId, input.motherId, input.isFamilyMember ? 1 : 0, input.vitalStatus, input.deathDate, enc, input.notes),
      stmt(c.env, 'INSERT INTO household_members (person_id, household_id, house_id, relation) VALUES (?,?,?,?)', id, input.householdId, input.houseId ?? null, input.relation ?? 'child'),
      ...(input.occupation ? [stmt(c.env, 'UPDATE persons SET occupation = ? WHERE id = ?', input.occupation, id)] : []),
      ...(() => { const ach = achievementSets(input as Record<string, unknown>); return ach.cols.length ? [stmt(c.env, `UPDATE persons SET ${ach.cols.join(', ')} WHERE id = ?`, ...ach.vals, id)] : []; })(),
      auditStmt(c.env, a.userId, 'person.create', 'person', id),
    ]);
    await invalidateCensus(c.env, branchId);
    return c.json({ id }, 201);
  })
  .patch('/persons/:id', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const branchId = await branchOfPerson(c.env, id);
    if (!canEditPerson(a, branchId)) throw forbidden();
    const raw = (await body(c.req.raw)) as Record<string, unknown>;
    const parsed = parse(personUpdateSchema, raw);
    // Zod 4 applies `.default(null)` even inside `.partial()`, so keep only the keys the client sent:
    // otherwise a PATCH of one field would null the birth date, parents and the rest.
    const input = Object.fromEntries(Object.entries(parsed).filter(([k]) => raw && typeof raw === 'object' && k in raw)) as Partial<typeof parsed>;
    // Parents change only through PUT /persons/:id/parents (D48), which checks and audits each link.
    if ('fatherId' in input || 'motherId' in input) throw new ApiError(400, 'use_parents', 'غيّر الوالدين من زر الربط في صفحة الشخص');
    const map: Record<string, string> = { fullName: 'full_name', gender: 'gender', birthDate: 'birth_date', vitalStatus: 'vital_status', deathDate: 'death_date', notes: 'notes', isFamilyMember: 'is_family_member', occupation: 'occupation' };
    const sets: string[] = []; const vals: unknown[] = [];
    for (const [k, col] of Object.entries(map)) if (k in input && (input as Record<string, unknown>)[k] !== undefined) { sets.push(`${col} = ?`); const v = (input as Record<string, unknown>)[k]; vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v); }
    const ach = achievementSets(input as Record<string, unknown>); sets.push(...ach.cols); vals.push(...ach.vals);
    if (input.nationalId !== undefined) { sets.push('national_id_enc = ?'); vals.push(input.nationalId ? await encryptField(input.nationalId, c.env.ID_ENC_KEY) : null); }
    if (!sets.length) return c.json({ ok: true });
    // D82: correcting a person's gender (imported files where a widow's family was saved as a man's). Parent links move with it:
    // as a man he was his children's father, as a woman she is their mother. Refused where the record would contradict itself.
    const genderFix: ReturnType<typeof stmt>[] = [];
    if (input.gender) {
      const cur = await first<{ gender: 'm' | 'f'; photo_id: string | null }>(c.env, 'SELECT gender, photo_id FROM persons WHERE id = ?', id);
      if (!cur) throw notFound('الشخص غير موجود');
      if (cur.gender !== input.gender) {
        if (await first(c.env, 'SELECT 1 FROM marriages WHERE husband_id = ? OR wife_id = ?', id, id)) throw new ApiError(409, 'gender_has_marriage', 'له زواج مسجل. لا يمكن تصحيح الجنس قبل تصحيح الزواج');
        if (input.gender === 'f' && cur.photo_id) throw new ApiError(409, 'gender_has_photo', 'له صورة، والصور للرجال فقط. أزل الصورة أولًا');
        const toMother = input.gender === 'f';
        const kids = await all<{ id: string; other: string | null }>(c.env, toMother ? 'SELECT id, mother_id AS other FROM persons WHERE father_id = ?' : 'SELECT id, father_id AS other FROM persons WHERE mother_id = ?', id);
        if (kids.some((k) => k.other && k.other !== id)) throw new ApiError(409, 'gender_child_linked', toMother ? 'أحد أبنائه مربوط بأم أخرى. صحّح ربطه أولًا' : 'أحد أبنائها مربوط بأب آخر. صحّح ربطه أولًا');
        if (!toMother && await first(c.env, 'SELECT 1 FROM houses WHERE mother_person_id = ?', id)) throw new ApiError(409, 'gender_house_mother', 'هي أم لبيت في أسرة. لا يمكن تصحيح الجنس');
        genderFix.push(
          stmt(c.env, toMother ? 'UPDATE persons SET mother_id = ?, father_id = NULL, updated_at = ? WHERE father_id = ?' : 'UPDATE persons SET father_id = ?, mother_id = NULL, updated_at = ? WHERE mother_id = ?', id, nowIso(), id),
          auditStmt(c.env, a.userId, 'person.gender', 'person', id, { from: cur.gender, to: input.gender, children: kids.length }),
        );
      }
    }
    sets.push('updated_at = ?'); vals.push(nowIso());
    const batch = [stmt(c.env, `UPDATE persons SET ${sets.join(', ')} WHERE id = ?`, ...vals, id), ...genderFix, auditStmt(c.env, a.userId, 'person.update', 'person', id, { fields: Object.keys(input).filter((k) => k !== 'nationalId') })];
    if (input.vitalStatus && input.vitalStatus !== 'alive') batch.push(stmt(c.env, `UPDATE marriages SET status = 'widowed', end_date = COALESCE(?, end_date) WHERE husband_id = ? AND status = 'active'`, input.deathDate ?? null, id));
    await c.env.DB.batch(batch);
    if (branchId) await invalidateCensus(c.env, branchId);
    return c.json({ ok: true });
  })

  // ---------- a widow's late husband (D49) ----------
  .get('/persons/:id/late-husband', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditPerson(a, await branchOfPerson(c.env, id))) throw forbidden();
    // Children of her household with no father recorded: the ones the form offers to link.
    return c.json(await all(c.env, `SELECT p.id, p.full_name AS fullName, p.birth_date AS birthDate FROM persons p JOIN household_members hm ON hm.person_id = p.id
      WHERE hm.household_id = (SELECT household_id FROM household_members WHERE person_id = ?) AND p.id <> ? AND p.father_id IS NULL AND hm.relation = 'child' ORDER BY p.birth_date`, id, id));
  })
  .post('/persons/:id/late-husband', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const input = parse(lateHusbandSchema, await body(c.req.raw));
    const w = await first<{ gender: string; vital_status: string }>(c.env, 'SELECT gender, vital_status FROM persons WHERE id = ?', id);
    if (!w) throw notFound('الشخص غير موجود');
    const branchId = await branchOfPerson(c.env, id);
    if (!canEditPerson(a, branchId)) throw forbidden();
    if (w.gender !== 'f' || w.vital_status !== 'alive') throw new ApiError(400, 'validation', 'هذا للزوجة الأرملة فقط');
    if (await first(c.env, `SELECT 1 FROM marriages mr JOIN persons h ON h.id = mr.husband_id WHERE mr.wife_id = ? AND mr.status = 'active' AND h.vital_status = 'alive'`, id)) {
      throw new ApiError(409, 'has_husband', 'لها زوج حي مسجل. سجّل وفاته من صفحته بدل إضافة زوج جديد');
    }
    const hh = await first<{ household_id: string }>(c.env, 'SELECT household_id FROM household_members WHERE person_id = ?', id);
    const kids: { id: string; birth_date: string | null; mother_id: string | null }[] = [];
    for (const cid of new Set(input.childIds)) {
      const k = await first<{ id: string; birth_date: string | null; mother_id: string | null; father_id: string | null; household_id: string | null }>(c.env,
        'SELECT p.id, p.birth_date, p.mother_id, p.father_id, hm.household_id FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id WHERE p.id = ?', cid);
      if (!k || !hh || k.household_id !== hh.household_id) throw new ApiError(400, 'validation', 'أحد الأبناء ليس من هذه الأسرة');
      if (k.father_id) throw new ApiError(409, 'has_father', 'أحد الأبناء له أب مسجل. غيّره من صفحته');
      if (input.deathDate && k.birth_date && input.deathDate < `${Number(k.birth_date.slice(0, 4)) - 1}${k.birth_date.slice(4)}`) throw new ApiError(400, 'parent_died', 'تاريخ الوفاة قبل ميلاد أحد الأبناء بأكثر من سنة');
      kids.push(k);
    }
    const husbandId = uid();
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO persons (id, full_name, gender, vital_status, death_date, is_family_member, branch_id) VALUES (?,?,?,?,?,?,?)',
        husbandId, input.fullName, 'm', input.vitalStatus, input.deathDate, input.isFamilyMember ? 1 : 0, branchId),
      stmt(c.env, `INSERT INTO marriages (id, husband_id, wife_id, status, end_date) VALUES (?,?,?,'widowed',?)`, uid(), husbandId, id, input.deathDate),
      auditStmt(c.env, a.userId, 'person.create', 'person', husbandId, { lateHusbandOf: id }),
      ...kids.flatMap((k) => [
        stmt(c.env, 'UPDATE persons SET father_id = ?, mother_id = COALESCE(mother_id, ?), updated_at = ? WHERE id = ?', husbandId, id, nowIso(), k.id),
        auditStmt(c.env, a.userId, 'person.link_parent', 'person', k.id, { role: 'father', from: null, to: husbandId }),
      ]),
    ]);
    if (branchId) await invalidateCensus(c.env, branchId);
    return c.json({ id: husbandId }, 201);
  })

  // ---------- a member who marries or separates becomes a household of their own (D52) ----------
  .get('/persons/:id/own-household', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditPerson(a, await branchOfPerson(c.env, id))) throw forbidden();
    return c.json(await ownHouseholdMovers(c.env, id));
  })
  .post('/persons/:id/own-household', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const p = await first<{ vital_status: string; birth_date: string | null; household_id: string | null; relation: string | null }>(c.env,
      'SELECT p.vital_status, p.birth_date, hm.household_id, hm.relation FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id WHERE p.id = ?', id);
    if (!p) throw notFound('الشخص غير موجود');
    const branchId = await branchOfPerson(c.env, id);
    if (!canEditPerson(a, branchId)) throw forbidden();
    if (!p.household_id || !branchId) throw new ApiError(400, 'validation', 'ليس ضمن أسرة');
    if (p.relation === 'head') throw new ApiError(409, 'already_head', 'هو رب هذه الأسرة');
    if (p.vital_status !== 'alive') throw new ApiError(400, 'validation', 'للأحياء فقط');
    if (p.birth_date && p.birth_date > `${new Date().getUTCFullYear() - 16}${new Date().toISOString().slice(4, 10)}`) throw new ApiError(400, 'validation', 'عمره أقل من 16 سنة');
    const movers = await ownHouseholdMovers(c.env, id);
    const hh = uid();
    const batch: D1PreparedStatement[] = [
      stmt(c.env, 'INSERT INTO households (id, branch_id, head_person_id) VALUES (?,?,?)', hh, branchId, id),
      stmt(c.env, `UPDATE household_members SET household_id = ?, house_id = NULL, relation = 'head' WHERE person_id = ?`, hh, id),
      stmt(c.env, `UPDATE users SET role = 'head' WHERE person_id = ? AND role = 'member'`, id),
    ];
    const houseOf = new Map<string, string>();
    for (const w of movers.wives) {
      const house = uid(); houseOf.set(w.id, house);
      batch.push(stmt(c.env, 'INSERT INTO houses (id, household_id, mother_person_id) VALUES (?,?,?)', house, hh, w.id),
        stmt(c.env, `UPDATE household_members SET household_id = ?, house_id = ?, relation = 'wife' WHERE person_id = ?`, hh, house, w.id));
    }
    for (const k of movers.children) batch.push(stmt(c.env, `UPDATE household_members SET household_id = ?, house_id = ?, relation = 'child' WHERE person_id = ?`, hh, (k.motherId && houseOf.get(k.motherId)) ?? null, k.id));
    batch.push(auditStmt(c.env, a.userId, 'household.split', 'household', hh, { from: p.household_id, head: id, wives: movers.wives.length, children: movers.children.length }));
    await c.env.DB.batch(batch);
    await invalidateCensus(c.env, branchId);
    return c.json({ id: hh }, 201);
  })

  // ---------- parent links (D48) ----------
  .get('/parent-search', async (c) => {
    const a = c.get('actor');
    if (a.role !== 'high_committee' && a.role !== 'branch_rep') throw forbidden();
    const gender = c.req.query('gender') === 'f' ? 'f' : 'm';
    return c.json(await searchParents(c.env, (c.req.query('q') ?? '').trim(), gender, true));
  })
  .put('/persons/:id/parents', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const input = parse(parentLinkSchema, await body(c.req.raw));
    const branchId = await branchOfPerson(c.env, id);
    if (!(await first(c.env, 'SELECT 1 FROM persons WHERE id = ?', id))) throw notFound('الشخص غير موجود');
    if (!canEditPerson(a, branchId)) throw forbidden();
    await c.env.DB.batch(await parentLinkStatements(c.env, a.userId, id, input.role, input.parentId));
    // A dead or martyred parent changes orphan status.
    if (branchId) await invalidateCensus(c.env, branchId);
    return c.json({ ok: true });
  })
  .post('/persons/:id/parents/new', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const input = parse(ancestorCreateSchema, await body(c.req.raw));
    const child = await first<{ id: string }>(c.env, 'SELECT id FROM persons WHERE id = ?', id);
    if (!child) throw notFound('الشخص غير موجود');
    const branchId = await branchOfPerson(c.env, id);
    if (!canEditPerson(a, branchId)) throw forbidden();
    const parentId = uid();
    const col = PARENT_COL[input.role];
    const old = await first<{ v: string | null }>(c.env, `SELECT ${col} AS v FROM persons WHERE id = ?`, id);
    await c.env.DB.batch([
      // No household: the new ancestor belongs to the child's branch, so that branch's rep can edit him later.
      stmt(c.env, 'INSERT INTO persons (id, full_name, gender, vital_status, is_family_member, branch_id) VALUES (?,?,?,?,?,?)',
        parentId, input.fullName, input.role === 'father' ? 'm' : 'f', input.vitalStatus, input.isFamilyMember ? 1 : 0, branchId),
      auditStmt(c.env, a.userId, 'person.create', 'person', parentId, { ancestorOf: id }),
      stmt(c.env, `UPDATE persons SET ${col} = ?, updated_at = ? WHERE id = ?`, parentId, nowIso(), id),
      auditStmt(c.env, a.userId, 'person.link_parent', 'person', id, { role: input.role, from: old?.v ?? null, to: parentId }),
    ]);
    if (branchId) await invalidateCensus(c.env, branchId);
    return c.json({ id: parentId }, 201);
  })
  .post('/marriages', async (c) => {
    const a = c.get('actor'); const input = parse(marriageCreateSchema, await body(c.req.raw));
    const hm = await first<{ household_id: string; branch_id: string }>(c.env, 'SELECT hm.household_id, h.branch_id FROM household_members hm JOIN households h ON h.id = hm.household_id WHERE hm.person_id = ?', input.husbandId);
    if (!hm || !canEditRegistry(a, hm.branch_id)) throw forbidden();
    const id = uid(); const houseId = uid();
    const batch = [stmt(c.env, 'INSERT INTO marriages (id, husband_id, wife_id, start_date) VALUES (?,?,?,?)', id, input.husbandId, input.wifeId, input.startDate)];
    if (input.createHouse) {
      batch.push(stmt(c.env, 'INSERT INTO houses (id, household_id, mother_person_id) VALUES (?,?,?)', houseId, hm.household_id, input.wifeId));
      batch.push(stmt(c.env, `INSERT INTO household_members (person_id, household_id, house_id, relation) VALUES (?,?,?,'wife') ON CONFLICT(person_id) DO UPDATE SET household_id = excluded.household_id, house_id = excluded.house_id, relation = 'wife'`, input.wifeId, hm.household_id, houseId));
    }
    batch.push(auditStmt(c.env, a.userId, 'marriage.create', 'marriage', id));
    await c.env.DB.batch(batch);
    await invalidateCensus(c.env, hm.branch_id);
    return c.json({ id }, 201);
  })
  .patch('/marriages/:id', async (c) => {
    const a = c.get('actor'); const input = parse(marriageUpdateSchema, await body(c.req.raw));
    const m = await first<{ husband_id: string }>(c.env, 'SELECT husband_id FROM marriages WHERE id = ?', c.req.param('id'));
    if (!m) throw notFound();
    const branchId = await branchOfPerson(c.env, m.husband_id);
    if (!canEditPerson(a, branchId)) throw forbidden();
    await c.env.DB.batch([stmt(c.env, 'UPDATE marriages SET status = ?, end_date = ? WHERE id = ?', input.status, input.endDate, c.req.param('id')), auditStmt(c.env, a.userId, 'marriage.update', 'marriage', c.req.param('id'), input)]);
    await invalidateCensus(c.env, branchId);
    return c.json({ ok: true });
  })

  // ---------- requests ----------
  .get('/requests', async (c) => {
    const a = c.get('actor');
    if (a.role === 'orphans_committee') return c.json([]);
    const scoped = a.role === 'branch_rep';
    const joins = await all<Record<string, string | number | null>>(c.env, `SELECT j.id, j.full_name, j.person_id, j.created_at, j.kba_score, j.kba_total, b.name AS branch_name, u.phone, p.full_name AS person_name,
      (SELECT 1 FROM household_members hm JOIN households h ON h.id = hm.household_id JOIN branches hb ON hb.id = h.branch_id WHERE hm.person_id = j.person_id AND hb.is_holding = 1) AS held,
      (SELECT COUNT(*) FROM join_requests j2 JOIN users u2 ON u2.id = j2.user_id WHERE j2.status = 'pending' AND j2.id <> j.id AND u2.phone = u.phone AND u2.deleted_at IS NULL) AS dupes FROM join_requests j JOIN branches b ON b.id = j.branch_id JOIN users u ON u.id = j.user_id LEFT JOIN persons p ON p.id = j.person_id
      WHERE j.status = 'pending' ${scoped ? 'AND j.branch_id = ?' : ''} ORDER BY j.created_at`, ...(scoped ? [a.branchId] : []));
    const changes = await all<Record<string, string | null>>(c.env, `SELECT cr.id, cr.kind, cr.payload, cr.created_at, b.name AS branch_name, hp.full_name AS head_name FROM change_requests cr JOIN households h ON h.id = cr.household_id JOIN branches b ON b.id = h.branch_id LEFT JOIN persons hp ON hp.id = h.head_person_id
      WHERE cr.status = 'pending' ${scoped ? 'AND h.branch_id = ?' : ''} ORDER BY cr.created_at`, ...(scoped ? [a.branchId] : []));
    const KIND: Record<string, string> = { add_newborn: 'تسجيل مولود', record_death: 'تسجيل وفاة', marriage: 'تسجيل زواج', divorce: 'تسجيل طلاق', edit_person: 'تعديل بيانات', achievement: 'إضافة إنجاز', link_parent: 'ربط بالوالد' };
    return c.json([
      ...joins.map((j) => ({
        id: j.id, type: 'join', kind: 'join', title: `طلب انضمام: ${j.full_name}`,
        // The phone is not verified by SMS (DESIGN D41): the rep calls it before approving. The score is a hint, not proof.
        subtitle: [j.person_name ? `يقول إنه: ${j.person_name}` : 'لم يحدد اسمه في السجل', j.held ? 'أسرته في بلا فرع، وتنتقل إلى هذا الفرع عند الموافقة' : null, `الجوال:\u00a0\u2066${j.phone}\u2069`,
          j.kba_total ? `أجاب صحيحًا ${j.kba_score} من ${j.kba_total} من أسئلة السجل` : j.person_name ? 'لم يُجب عن أسئلة السجل' : null].filter(Boolean).join(' · '),
        phone: j.phone, kbaScore: j.kba_score, kbaTotal: j.kba_total, kbaWeak: kbaWeak(j.kba_score as number | null, j.kba_total as number | null), dupes: Number(j.dupes ?? 0), branchName: j.branch_name, createdAt: j.created_at,
      })),
      ...(await Promise.all(changes.map(async (r) => ({ id: r.id, type: 'change', kind: r.kind, title: KIND[r.kind!] ?? r.kind, subtitle: `أسرة ${r.head_name ?? '—'}`, branchName: r.branch_name, createdAt: r.created_at, payload: JSON.parse(r.payload!),
        ...(r.kind === 'link_parent' ? { detail: await linkParentDetail(c.env, JSON.parse(r.payload!)) } : {}) })))),
    ]);
  })
  .post('/requests/:type/:id/decide', async (c) => {
    const a = c.get('actor'); const { decision, reason, role } = parse(decideSchema, await body(c.req.raw));
    const type = c.req.param('type'); const id = c.req.param('id');
    if (type === 'join') {
      const j = await first<{ user_id: string; branch_id: string; person_id: string | null; status: string }>(c.env, 'SELECT user_id, branch_id, person_id, status FROM join_requests WHERE id = ?', id);
      if (!j || j.status !== 'pending') throw notFound('الطلب غير موجود أو تم البت فيه');
      if (!canDecideRequests(a, j.branch_id)) throw forbidden();
      if (decision === 'reject') {
        await c.env.DB.batch([stmt(c.env, `UPDATE join_requests SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ?`, a.userId, nowIso(), id), auditStmt(c.env, a.userId, 'join.reject', 'join_request', id, { reason })]);
        return c.json({ ok: true });
      }
      if (await first(c.env, `SELECT 1 FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) AND id <> ? AND status = 'active' AND deleted_at IS NULL`, j.user_id, j.user_id)) {
        throw new ApiError(409, 'phone_registered', 'هذا الرقم مرتبط بحساب فعّال آخر. إن كان الحساب القديم لصاحب الرقم فاستخدم خيار السماح بجهاز جديد بدل الموافقة');
      }
      if (j.person_id && (await first(c.env, 'SELECT 1 FROM users WHERE person_id = ? AND id <> ? AND deleted_at IS NULL', j.person_id, j.user_id))) {
        throw new ApiError(409, 'person_taken', 'هذا الاسم مرتبط بحساب آخر');
      }
      // D55: a person found under the holding branch asked to join a real branch: their household moves there on approval.
      const held = j.person_id ? await first<{ household_id: string; branch_id: string }>(c.env, `SELECT h.id AS household_id, h.branch_id FROM household_members hm JOIN households h ON h.id = hm.household_id
        JOIN branches b ON b.id = h.branch_id WHERE hm.person_id = ? AND b.is_holding = 1`, j.person_id) : null;
      const moving = held && held.branch_id !== j.branch_id ? moveHouseholdsStmts(c.env, [held.household_id], held.branch_id, j.branch_id, a.userId, { via: 'join', joinRequestId: id }) : [];
      const isHead = j.person_id ? !!(await first(c.env, 'SELECT 1 FROM households WHERE head_person_id = ?', j.person_id)) : false;
      const newRole = role && a.role === 'high_committee' ? role : isHead ? 'head' : 'member';
      // D61: other pending requests from the same phone can never be approved (one active account per phone), so they close with this one.
      const others = await all<{ id: string }>(c.env, `SELECT j2.id FROM join_requests j2 JOIN users u2 ON u2.id = j2.user_id
        WHERE j2.status = 'pending' AND j2.id <> ? AND u2.phone = (SELECT phone FROM users WHERE id = ?) AND u2.deleted_at IS NULL`, id, j.user_id);
      const closeOthers = others.flatMap((o) => [
        stmt(c.env, `UPDATE join_requests SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`, a.userId, nowIso(), o.id),
        auditStmt(c.env, a.userId, 'join.auto_reject', 'join_request', o.id, { reason: 'تمت الموافقة على طلب آخر لهذا الرقم', approvedRequestId: id }),
      ]);
      // A phone may have signed in from another account without ever sending a join request.
      // Archive those unfinished duplicate accounts when this phone is approved elsewhere.
      const approvedAt = nowIso();
      const archiveDuplicateAccounts = [
        // One audit row per archived account (D78), written before the update below changes the rows it selects.
        stmt(c.env, `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, meta) SELECT lower(hex(randomblob(16))), ?, 'user.deleted', 'user', id, ? FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) AND id <> ? AND status = 'pending' AND deleted_at IS NULL`,
          a.userId, JSON.stringify({ reason: 'حساب مكرر غير مكتمل لرقم وُوفق على طلبه', approvedRequestId: id }), j.user_id, j.user_id),
        stmt(c.env, `UPDATE sessions SET revoked_at = ? WHERE user_id IN (SELECT id FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) AND id <> ? AND status = 'pending' AND deleted_at IS NULL) AND revoked_at IS NULL`, approvedAt, j.user_id, j.user_id),
        stmt(c.env, `UPDATE users SET deleted_at = ?, status = 'blocked' WHERE phone = (SELECT phone FROM users WHERE id = ?) AND id <> ? AND status = 'pending' AND deleted_at IS NULL`, approvedAt, j.user_id, j.user_id),
      ];
      await c.env.DB.batch([
        stmt(c.env, `UPDATE join_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ?`, a.userId, nowIso(), id),
        stmt(c.env, `UPDATE users SET status = 'active', branch_id = ?, person_id = COALESCE(?, person_id), role = CASE WHEN role IN ('member','head') THEN ? ELSE role END WHERE id = ?`, j.branch_id, j.person_id, newRole, j.user_id),
        stmt(c.env, 'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', FAMILY_CHANNEL_ID, j.user_id),
        ...moving,
        ...closeOthers,
        ...archiveDuplicateAccounts,
        auditStmt(c.env, a.userId, 'join.approve', 'join_request', id, { role: newRole }),
      ]);
      if (moving.length) await Promise.all([invalidateCensus(c.env, held!.branch_id), invalidateCensus(c.env, j.branch_id)]);
      c.executionCtx.waitUntil(pushToUsers(c.env, [j.user_id], 'تمت الموافقة على انضمامك', 'أهلًا بك في تطبيق العائلة', { type: 'approved' }));
      return c.json({ ok: true });
    }
    if (type === 'change') {
      const r = await first<{ household_id: string; kind: string; payload: string; status: string; requested_by: string }>(c.env, 'SELECT household_id, kind, payload, status, requested_by FROM change_requests WHERE id = ?', id);
      if (!r || r.status !== 'pending') throw notFound('الطلب غير موجود أو تم البت فيه');
      const branchId = await branchOfHousehold(c.env, r.household_id);
      if (!canDecideRequests(a, branchId)) throw forbidden();
      const applied = decision === 'approve' ? await applyChange(c.env, r, a.userId) : [];
      await c.env.DB.batch([
        ...applied,
        stmt(c.env, 'UPDATE change_requests SET status = ?, decided_by = ?, reason = ?, decided_at = ? WHERE id = ?', decision === 'approve' ? 'approved' : 'rejected', a.userId, reason ?? null, nowIso(), id),
        auditStmt(c.env, a.userId, `change.${decision}`, 'change_request', id, { kind: r.kind }),
      ]);
      await invalidateCensus(c.env, branchId);
      c.executionCtx.waitUntil(pushToUsers(c.env, [r.requested_by], decision === 'approve' ? 'تمت الموافقة على طلبك' : 'تم رفض طلبك', 'افتح التطبيق للتفاصيل', { type: 'request' }));
      return c.json({ ok: true });
    }
    throw notFound();
  })

  // ---------- users, audit, export ----------
  .get('/users', async (c) => {
    if (!canManageUsers(c.get('actor'))) throw forbidden();
    const q = (c.req.query('q') ?? '').trim();
    // D78: the filters run here, so they cover every account and not only the first page.
    const status = ['pending', 'active', 'blocked'].includes(c.req.query('status') ?? '') ? c.req.query('status')! : null;
    const role = (ROLES as readonly string[]).includes(c.req.query('role') ?? '') ? c.req.query('role')! : null;
    const branchId = c.req.query('branchId') || null;
    const offset = Math.max(0, Math.min(100_000, Number(c.req.query('offset')) || 0));
    // A pending row with no name is a phone that signed in and never sent a join request (owner report 2026-12-06: "بلا اسم"):
    // listed last, with the day it signed in, so the committee can tell it apart and block it if needed.
    return c.json(await all(c.env, `SELECT u.id, u.role, u.status, u.branch_id AS branchId, b.name AS branchName, u.created_at AS createdAt, COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = u.id ORDER BY created_at DESC LIMIT 1)) AS fullName
      FROM users u LEFT JOIN persons p ON p.id = u.person_id LEFT JOIN branches b ON b.id = u.branch_id WHERE u.deleted_at IS NULL
      AND NOT (u.status = 'pending' AND u.person_id IS NULL AND EXISTS (SELECT 1 FROM users active WHERE active.phone = u.phone AND active.status = 'active' AND active.deleted_at IS NULL AND active.id <> u.id))
      AND (? IS NULL OR u.status = ?) AND (? IS NULL OR u.role = ?) AND (? IS NULL OR u.branch_id = ?)
      AND (? = '' OR ${nameKeySql('fullName')} LIKE ?) ORDER BY fullName IS NULL, fullName, u.created_at DESC LIMIT 100 OFFSET ?`, status, status, role, role, branchId, branchId, q, `%${nameKey(q)}%`, offset));
  })
  .patch('/users/:id', async (c) => {
    const a = c.get('actor'); if (!canManageUsers(a)) throw forbidden();
    const input = parse(userUpdateSchema, await body(c.req.raw)); const id = c.req.param('id');
    // Nobody changes their own role or status (owner report 2026-12-06); another committee member does it.
    if (id === a.userId && (input.role || input.status || input.branchId !== undefined)) throw new ApiError(400, 'self_change', 'لا يمكنك تغيير صلاحية حسابك أو حالته بنفسك. يغيّرها عضو آخر في اللجنة العليا');
    if (input.role === 'branch_rep' && !input.branchId && !(await first<{ branch_id: string | null }>(c.env, 'SELECT branch_id FROM users WHERE id = ? AND branch_id IS NOT NULL', id))) throw new ApiError(400, 'validation', 'مندوب الفرع يحتاج فرعًا', { branchId: 'اختر الفرع' });
    const batch = [];
    if (input.role) batch.push(stmt(c.env, 'UPDATE users SET role = ? WHERE id = ?', input.role, id));
    if (input.branchId) await liveBranch(c.env, input.branchId);
    if (input.branchId !== undefined) batch.push(stmt(c.env, 'UPDATE users SET branch_id = ? WHERE id = ?', input.branchId, id));
    if (input.status) {
      batch.push(stmt(c.env, 'UPDATE users SET status = ? WHERE id = ?', input.status, id));
      if (input.status === 'blocked') {
        batch.push(stmt(c.env, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), id));
        batch.push(stmt(c.env, 'DELETE FROM device_grants WHERE user_id = ?', id));
      }
    }
    batch.push(auditStmt(c.env, a.userId, 'user.update', 'user', id, input));
    await c.env.DB.batch(batch);
    return c.json({ ok: true });
  })
  // ---------- "allow a new device" without questions (DESIGN D42) ----------
  .get('/device-grants/users', async (c) => {
    const a = c.get('actor'); if (!canOpenDeviceGrants(a)) throw forbidden();
    const q = (c.req.query('q') ?? '').trim();
    const scoped = a.role !== 'high_committee';
    return c.json(await all(c.env, `SELECT u.id, u.role, u.phone, b.name AS branchName, COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = u.id ORDER BY created_at DESC LIMIT 1)) AS fullName
      FROM users u LEFT JOIN persons p ON p.id = u.person_id LEFT JOIN branches b ON b.id = u.branch_id
      WHERE u.status = 'active' AND u.deleted_at IS NULL ${scoped ? `AND u.branch_id = ? AND u.role IN ('member','head')` : ''} AND (? = '' OR ${nameKeySql('fullName')} LIKE ? OR u.phone LIKE ?)
      ORDER BY fullName LIMIT 50`, ...(scoped ? [a.branchId] : []), q, `%${nameKey(q)}%`, `%${q}%`));
  })
  .post('/users/:id/device-grant', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const t = await first<{ role: Role; branch_id: string | null; phone: string }>(c.env, `SELECT role, branch_id, phone FROM users WHERE id = ? AND status = 'active' AND deleted_at IS NULL`, id);
    if (!t) throw notFound('الحساب غير موجود أو غير فعّال');
    if (!canGrantDevice(a, { role: t.role, branchId: t.branch_id })) throw forbidden();
    const expiresAt = new Date(Date.now() + GRANT_MINUTES * 60_000).toISOString();
    await c.env.DB.batch([
      stmt(c.env, 'DELETE FROM device_grants WHERE user_id = ? AND used_at IS NULL', id),
      stmt(c.env, 'INSERT INTO device_grants (id, user_id, created_by, expires_at) VALUES (?,?,?,?)', uid(), id, a.userId, expiresAt),
      stmt(c.env, 'DELETE FROM otp_guard WHERE phone = ?', t.phone), // also lifts a 24-hour question lock
      auditStmt(c.env, a.userId, 'device_grant.issue', 'user', id),
    ]);
    return c.json({ expiresAt }, 201);
  })
  .post('/users/:id/stop-access', async (c) => {
    // "Someone else got into my account" (D42): signs the account out everywhere and stops question login for its number
    // until the rep calls the real owner and allows a new device. Same permission as the grant.
    const a = c.get('actor'); const id = c.req.param('id');
    const t = await first<{ role: Role; branch_id: string | null; phone: string }>(c.env, `SELECT role, branch_id, phone FROM users WHERE id = ? AND status = 'active' AND deleted_at IS NULL`, id);
    if (!t) throw notFound('الحساب غير موجود أو غير فعّال');
    if (!canGrantDevice(a, { role: t.role, branchId: t.branch_id })) throw forbidden();
    await c.env.DB.batch([
      stmt(c.env, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), id),
      stmt(c.env, 'DELETE FROM device_grants WHERE user_id = ?', id),
      stmt(c.env, `INSERT INTO otp_guard (phone, failures, locked_until) VALUES (?, 0, '9999-12-31T00:00:00Z') ON CONFLICT(phone) DO UPDATE SET failures = 0, locked_until = excluded.locked_until`, t.phone),
      auditStmt(c.env, a.userId, 'user.stop_access', 'user', id),
    ]);
    return c.json({ ok: true });
  })
  // ---------- chat reports (App Store 1.2: act on objectionable content) ----------
  .get('/reports', async (c) => {
    if (!canModerate(c.get('actor'))) throw forbidden();
    const status = c.req.query('status') === 'closed' ? 'closed' : 'open';
    const rows = await all<Record<string, string | number | null>>(c.env, `SELECT r.id, r.reason, r.status, r.created_at AS createdAt, r.message_id AS messageId,
        m.body AS messageBody, m.original_body AS messageOriginal, m.deleted_at IS NOT NULL AS messageDeleted, COALESCE(m.sender_id, an.author_id, r.user_id, md.uploader_id) AS reportedUserId,
        CASE WHEN md.deleted_at IS NULL THEN r.media_id END AS mediaId, md.kind AS mediaKind,
        CASE WHEN m.kind = 'voice' THEN NULL ELSE m.media_id END AS messageMediaId, CASE WHEN m.kind = 'voice' THEN m.media_id END AS messageVoiceId, r.announcement_id AS announcementId, an.title AS announcementTitle, an.image_key AS announcementImageId,
        COALESCE(rp.full_name, 'مستخدم') AS reporterName, tp.full_name AS reportedName
      FROM reports r LEFT JOIN messages m ON m.id = r.message_id LEFT JOIN announcements an ON an.id = r.announcement_id LEFT JOIN media md ON md.id = r.media_id
      LEFT JOIN users ru ON ru.id = r.reporter_id LEFT JOIN persons rp ON rp.id = ru.person_id
      LEFT JOIN users tu ON tu.id = COALESCE(m.sender_id, an.author_id, r.user_id, md.uploader_id) LEFT JOIN persons tp ON tp.id = tu.person_id
      WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 100`, status);
    return c.json(rows.map((r) => ({ ...r, messageDeleted: !!r.messageDeleted })));
  })
  .post('/reports/:id/decide', async (c) => {
    const a = c.get('actor'); if (!canModerate(a)) throw forbidden();
    const { action } = parse(reportDecideSchema, await body(c.req.raw)); const id = c.req.param('id');
    const r = await first<{ message_id: string | null; media_id: string | null; announcement_id: string | null; image_key: string | null; photo_id: string | null; target: string | null; status: string }>(c.env,
      `SELECT r.message_id, m.media_id, r.announcement_id, an.image_key, r.media_id AS photo_id, COALESCE(m.sender_id, an.author_id, r.user_id, md.uploader_id) AS target, r.status
       FROM reports r LEFT JOIN messages m ON m.id = r.message_id LEFT JOIN announcements an ON an.id = r.announcement_id LEFT JOIN media md ON md.id = r.media_id WHERE r.id = ?`, id);
    if (!r) throw notFound('البلاغ غير موجود');
    if (r.status !== 'open') throw new ApiError(409, 'already_decided', 'تم البت في هذا البلاغ');
    if (action === 'block_user' && (!r.target || r.target === a.userId)) throw new ApiError(400, 'validation', 'لا يمكن حظر هذا الحساب');
    const batch = [stmt(c.env, `UPDATE reports SET status = 'closed' WHERE id = ?`, id)];
    if (action !== 'dismiss' && r.message_id) {
      batch.push(stmt(c.env, `UPDATE messages SET body = '', deleted_at = ? WHERE id = ?`, nowIso(), r.message_id));
      batch.push(stmt(c.env, `UPDATE reports SET status = 'closed' WHERE message_id = ?`, r.message_id));
    }
    // D46: for a reported announcement, removing the content removes its image (the text stays for its author to fix or delete).
    if (action !== 'dismiss' && r.announcement_id) {
      batch.push(stmt(c.env, 'UPDATE announcements SET image_key = NULL WHERE id = ?', r.announcement_id));
      batch.push(stmt(c.env, `UPDATE reports SET status = 'closed' WHERE announcement_id = ?`, r.announcement_id));
    }
    // D46: a reported account or memorial photo is taken off the person and deleted.
    if (action !== 'dismiss' && r.photo_id) {
      batch.push(stmt(c.env, 'UPDATE persons SET photo_id = NULL WHERE photo_id = ?', r.photo_id));
      batch.push(stmt(c.env, `UPDATE reports SET status = 'closed' WHERE media_id = ?`, r.photo_id));
    }
    if (action === 'block_user' && r.target) {
      batch.push(stmt(c.env, `UPDATE users SET status = 'blocked' WHERE id = ?`, r.target));
      batch.push(stmt(c.env, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), r.target));
    }
    batch.push(auditStmt(c.env, a.userId, `report.${action}`, 'report', id));
    await c.env.DB.batch(batch);
    if (action !== 'dismiss') await removeMedia(c.env, [r.media_id, r.announcement_id ? r.image_key : null, r.photo_id]);
    return c.json({ ok: true });
  })
  .get('/audit', async (c) => {
    if (!canSeeAudit(c.get('actor'))) throw forbidden();
    // D78: filtered on the server, so a filter covers the whole log and not only the page on screen:
    // a group of actions (AUDIT_GROUPS), one account, part of the name of who did it, and a start date.
    const before = c.req.query('before') || null; const actorId = c.req.query('actorId') || null;
    const name = nameKey((c.req.query('q') ?? '').trim()); const since = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('since') ?? '') ? c.req.query('since')! : null;
    const group = AUDIT_GROUPS.find((g) => g.id === c.req.query('group'));
    const like = group ? `AND (${group.prefixes.map(() => 'l.action LIKE ?').join(' OR ')})` : '';
    return c.json(await all(c.env, `SELECT * FROM (SELECT l.id, l.action, l.entity, l.entity_id AS entityId, l.created_at AS createdAt, l.actor_id AS actorId, COALESCE(p.full_name, CASE WHEN l.actor_id IS NULL THEN 'النظام' ELSE 'مستخدم' END) AS actorName
      FROM audit_log l LEFT JOIN users u ON u.id = l.actor_id LEFT JOIN persons p ON p.id = u.person_id
      WHERE (? IS NULL OR l.created_at < ?) AND (? IS NULL OR l.actor_id = ?) AND (? IS NULL OR l.created_at >= ?) ${like}) x
      WHERE (? = '' OR ${nameKeySql('x.actorName')} LIKE ?) ORDER BY createdAt DESC LIMIT 100`,
      before, before, actorId, actorId, since, since, ...(group ? group.prefixes.map((x) => `${x}%`) : []), name, `%${name}%`));
  })
  .get('/needs', async (c) => {
    const a = c.get('actor');
    if (!canReadNeeds(a, a.branchId)) throw forbidden();
    const scoped = a.role === 'branch_rep' ? a.branchId : (c.req.query('branchId') || null);
    const gov = c.req.query('governorate') || null; const need = c.req.query('need') || null; const status = c.req.query('status') || null;
    const base = await all<{ household_id: string; head_name: string | null; branch_name: string; governorate: string; area: string | null; status: string; needs: string; note: string | null; updated_at: string; by_name: string | null }>(c.env,
      `SELECT s.household_id, s.governorate, s.area, s.status, s.needs, s.note, s.updated_at, p.full_name AS head_name, b.name AS branch_name, up.full_name AS by_name
       FROM household_status s JOIN households h ON h.id = s.household_id JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id
       LEFT JOIN users u ON u.id = s.updated_by LEFT JOIN persons up ON up.id = u.person_id
       WHERE (? IS NULL OR h.branch_id = ?) ORDER BY s.updated_at DESC LIMIT 2000`, scoped, scoped);
    const total = await first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM households WHERE (? IS NULL OR branch_id = ?)', scoped, scoped);
    const out: NeedsSummary = { reported: base.length, totalHouseholds: total?.n ?? 0, byGovernorate: {}, byStatus: {}, byNeed: {}, childrenByAge: Object.fromEntries(AGE_BANDS.map((b) => [b, 0])), nursing: 0, pregnancyOverdue: 0, pregnant: 0, rows: [] };
    for (const b of base) {
      const needs = JSON.parse(b.needs) as string[];
      out.byGovernorate[b.governorate] = (out.byGovernorate[b.governorate] ?? 0) + 1;
      out.byStatus[b.status] = (out.byStatus[b.status] ?? 0) + 1;
      for (const n of needs) out.byNeed[n] = (out.byNeed[n] ?? 0) + 1;
      if ((gov && b.governorate !== gov) || (status && b.status !== status) || (need && !needs.includes(need))) continue;
      out.rows.push({ householdId: b.household_id, governorate: b.governorate, area: b.area, status: b.status, needs, note: b.note, updatedAt: b.updated_at, updatedByName: b.by_name, headName: b.head_name, branchName: b.branch_name });
    }
    // D33: children by age band and pregnancies, for the households in view (filtered rows, or every household in scope when unfiltered).
    const filtered = gov || need || status ? new Set(out.rows.map((r) => r.householdId)) : null;
    const t = today();
    const kids = await all<{ household_id: string; birth_date: string }>(c.env, `SELECT hm.household_id, x.birth_date FROM persons x JOIN household_members hm ON hm.person_id = x.id JOIN households h ON h.id = hm.household_id
      WHERE (? IS NULL OR h.branch_id = ?) AND x.vital_status = 'alive' AND x.birth_date IS NOT NULL AND x.birth_date > date(?, '-16 years')`, scoped, scoped, t);
    for (const k of kids) { if (filtered && !filtered.has(k.household_id)) continue; const b = ageBand(k.birth_date, t); if (b) out.childrenByAge[b]++; }
    // D72: a pregnancy counts until its grace period past the due date; breastfeeding for two years after the birth.
    const preg = await all<{ household_id: string; pregnant: number; due_date: string | null; nursing_since: string | null }>(c.env, `SELECT hm.household_id, ph.pregnant, ph.due_date, ph.nursing_since FROM person_health ph
      JOIN household_members hm ON hm.person_id = ph.person_id JOIN households h ON h.id = hm.household_id JOIN persons x ON x.id = ph.person_id
      WHERE (ph.pregnant = 1 OR ph.nursing_since IS NOT NULL) AND x.vital_status = 'alive' AND (? IS NULL OR h.branch_id = ?)`, scoped, scoped);
    const inView = preg.filter((p) => !filtered || filtered.has(p.household_id));
    out.pregnant = inView.filter((p) => pregnancyActive(!!p.pregnant, p.due_date, t)).length;
    out.pregnancyOverdue = inView.filter((p) => pregnancyActive(!!p.pregnant, p.due_date, t) && pregnancyOverdue(!!p.pregnant, p.due_date, t)).length;
    out.nursing = inView.filter((p) => nursingActive(p.nursing_since, t)).length;
    await audit(c.env, a.userId, 'needs.view', 'household_status', null, { rows: out.rows.length });
    return c.json(out);
  })
  .get('/export', async (c) => {
    const a = c.get('actor'); if (!canExport(a)) throw forbidden();
    const kind = c.req.query('kind');
    let lines: unknown[][];
    if (kind === 'orphans') {
      const rows = await listOrphans(c.env, today(), maxAge(c.env));
      const KIND = { father: 'فاقد الأب', mother: 'فاقد الأم', both: 'فاقد الأبوين' };
      lines = [['الاسم', 'العمر', 'الفرع', 'الحالة', 'مكفول', 'المعيل'], ...rows.map((r) => [r.fullName, r.age, r.branchName, KIND[r.kind], r.sponsored ? 'نعم' : 'لا', r.providerName ?? ''])];
    } else if (kind === 'households') {
      // D37: the committee picks the columns. Defaults to the old three.
      const asked = (c.req.query('cols') ?? 'branch,head,members').split(',').filter((x): x is ExportColumn => (EXPORT_COLUMNS as readonly string[]).includes(x));
      const cols: ExportColumn[] = asked.length ? [...new Set(asked)] : ['branch', 'head', 'members'];
      const rows = await all<Record<string, string | number | null>>(c.env, `SELECT b.name AS branch, p.full_name AS head,
          (SELECT COUNT(*) FROM household_members hm WHERE hm.household_id = h.id) AS members,
          (SELECT COUNT(*) FROM household_members hm JOIN persons x ON x.id = hm.person_id WHERE hm.household_id = h.id AND x.vital_status = 'alive' AND x.birth_date > date('now', '-16 years')) AS children,
          s.governorate, s.area, s.status AS living, s.needs, pr.phone_primary AS phone, pr.phone_secondary AS phone2, pr.priority, pr.war_damage AS warDamage, pr.origin_area AS origin, pr.landmark, pr.abroad_country AS abroad,
          (SELECT COUNT(*) FROM person_health ph JOIN household_members hm ON hm.person_id = ph.person_id WHERE hm.household_id = h.id AND (ph.chronic_illness IS NOT NULL OR ph.disability IS NOT NULL OR ph.war_injury IS NOT NULL)) AS healthCases,
          pr.admin_notes AS notes
        FROM households h JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id
        LEFT JOIN household_status s ON s.household_id = h.id LEFT JOIN household_profile pr ON pr.household_id = h.id ORDER BY b.name, p.full_name`);
      const fmt = (col: ExportColumn, v: string | number | null) => {
        if (v === null || v === undefined) return '';
        if (col === 'governorate') return GOVERNORATE_LABELS[v as keyof typeof GOVERNORATE_LABELS] ?? v;
        if (col === 'living') return LIVING_STATUS_LABELS[v as keyof typeof LIVING_STATUS_LABELS] ?? v;
        if (col === 'warDamage') return WAR_DAMAGE_LABELS[v as keyof typeof WAR_DAMAGE_LABELS] ?? v;
        if (col === 'needs') return (JSON.parse(String(v)) as (keyof typeof NEED_LABELS)[]).map((n) => NEED_LABELS[n]).join('، ');
        return v;
      };
      lines = [cols.map((k) => EXPORT_COLUMN_LABELS[k]), ...rows.map((r) => cols.map((k) => fmt(k, r[k])))];
    } else if (kind === 'campaign') {
      const id = c.req.query('id') ?? '';
      const camp = await first<{ title: string }>(c.env, 'SELECT title FROM aid_campaigns WHERE id = ?', id);
      if (!camp) throw notFound('الحملة غير موجودة');
      const rows = await all<{ branch: string; head: string | null; status: keyof typeof RECIPIENT_STATUS_LABELS; note: string | null; marked_at: string | null }>(c.env,
        `SELECT b.name AS branch, p.full_name AS head, r.status, r.note, r.marked_at FROM aid_recipients r JOIN households h ON h.id = r.household_id JOIN branches b ON b.id = h.branch_id
         LEFT JOIN persons p ON p.id = h.head_person_id WHERE r.campaign_id = ? ORDER BY b.name, p.full_name`, id);
      lines = [['الحملة', 'الفرع', 'رب الأسرة', 'الحالة', 'ملاحظة', 'وقت التسجيل'], ...rows.map((r) => [camp.title, r.branch, r.head ?? '', RECIPIENT_STATUS_LABELS[r.status], r.note ?? '', r.marked_at?.slice(0, 16).replace('T', ' ') ?? ''])];
    } else if (kind === 'needs') {
      const rows = await all<{ branch: string; head: string | null; governorate: keyof typeof GOVERNORATE_LABELS; area: string | null; status: keyof typeof LIVING_STATUS_LABELS; needs: string; updated_at: string }>(c.env,
        `SELECT b.name AS branch, p.full_name AS head, s.governorate, s.area, s.status, s.needs, s.updated_at FROM household_status s JOIN households h ON h.id = s.household_id JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id ORDER BY b.name, p.full_name`);
      lines = [['الفرع', 'رب الأسرة', 'المحافظة', 'المنطقة', 'الحالة', 'الاحتياجات', 'آخر تحديث'], ...rows.map((r) => [r.branch, r.head ?? '', GOVERNORATE_LABELS[r.governorate], r.area ?? '', LIVING_STATUS_LABELS[r.status],
        (JSON.parse(r.needs) as (keyof typeof NEED_LABELS)[]).map((n) => NEED_LABELS[n]).join('، '), r.updated_at.slice(0, 10)])];
    } else throw new ApiError(400, 'validation', 'نوع التصدير غير معروف');
    await audit(c.env, a.userId, 'export', kind, null, { rows: lines.length - 1 });
    const csv = '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'); // BOM so Excel reads Arabic correctly
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="abutair-${kind}-${today()}.csv"`, 'cache-control': 'no-store' } });
  });
