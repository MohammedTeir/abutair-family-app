import { Hono } from 'hono';
import {
  AID_KIND_LABELS, addRecipientsSchema, ageOn, aidRequestDecideSchema, aidRequestSchema, campaignSchema, campaignUpdateSchema,
  canEditHealth, canEditRegistry, canManageAid, canNotify, canPrintFamilyFile, canReadAid, canReadHealth, canReadNeeds, canSeeHouseholdDetails,
  householdAdminSchema, householdProfileSchema, isOrphan, notifySchema, personHealthSchema, recipientUpdateSchema, suggestPriority,
  pregnancyActive, pregnancyMonth, pregnancyOverdue, nursingActive, addDaysIso, addMonthsIso, PREGNANCY_GRACE_DAYS, NURSING_MONTHS,
  type Actor, type AidRequest, type AppNotification, type Campaign, type CampaignDetail, type Completeness, type FamilyFile, type HouseholdProfile,
  type MyAid, type PersonCard, type PersonHealth, type PriorityFacts,
} from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, nowIso, parse, today, uid } from '../lib/http';
import { all, audit, auditStmt, first, run, stmt } from '../lib/db';
import { authed, active } from '../lib/auth';
import { householdFilterSql, notifyUsers, usersOfHouseholds, type Selector } from '../lib/notify';
import { householdDetail } from './registry';
import { AID_DOCS_MAX, putMedia, removeMedia } from '../lib/media';
import { isHeadOf, readStatus } from './family';

async function branchOfHousehold(env: Env, id: string) {
  const r = await first<{ branch_id: string }>(env, 'SELECT branch_id FROM households WHERE id = ?', id);
  if (!r) throw notFound('الأسرة غير موجودة');
  return r.branch_id;
}
async function personScope(env: Env, personId: string) {
  const r = await first<{ gender: 'm' | 'f'; vital_status: string; household_id: string | null; branch_id: string | null }>(env,
    'SELECT p.gender, p.vital_status, hm.household_id, h.branch_id FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id WHERE p.id = ?', personId);
  if (!r) throw notFound('الشخص غير موجود');
  return r;
}
const DOCS_SQL = (ref: string) => `(SELECT group_concat(id) FROM (SELECT id FROM media WHERE kind = 'aid_doc' AND ref_id = ${ref} AND deleted_at IS NULL ORDER BY created_at))`;
const withDocs = <T extends { docs: string | null }>(rows: T[]) => rows.map(({ docs, ...r }) => ({ ...r, documents: docs ? docs.split(',') : [] }));
/** D46 retention, run daily by the scheduled job: documents of requests closed (rejected or done) more than 90 days ago,
 *  and, as a backstop for requests never closed, any document older than 365 days. */
export async function purgeOldAidDocs(env: Env) {
  const ids = await all<{ id: string }>(env, `SELECT m.id FROM media m LEFT JOIN aid_requests r ON r.id = m.ref_id
    WHERE m.kind = 'aid_doc' AND m.deleted_at IS NULL AND ((r.status IN ('rejected','done') AND r.decided_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days'))
      OR m.created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-365 days'))`);
  await removeMedia(env, ids.map((x) => x.id));
  return ids.length;
}
const allCards = (h: Awaited<ReturnType<typeof householdDetail>>) => [h.head, ...h.houses.flatMap((x) => x.members), ...h.others].filter(Boolean) as PersonCard[];

// ---------- profile ----------
type ProfileRow = { phone_primary: string | null; phone_secondary: string | null; origin_area: string | null; abroad_country: string | null; landmark: string | null; war_damage: HouseholdProfile['warDamage']; priority: number | null; admin_notes: string | null; needs_review: number; updated_at: string };
const readProfileRow = (env: Env, id: string) => first<ProfileRow>(env, 'SELECT * FROM household_profile WHERE household_id = ?', id);

type HealthRow = { person_id: string; chronic_illness: string | null; disability: string | null; war_injury: string | null; pregnant: number; due_date: string | null; nursing_since: string | null; needs_review: number; updated_at: string };
const toHealth = (r: HealthRow | null, t = today()): PersonHealth => {
  const pregnant = !!r?.pregnant; const dueDate = r?.due_date ?? null; const now = pregnancyActive(pregnant, dueDate, t);
  return {
    chronicIllness: r?.chronic_illness ?? null, disability: r?.disability ?? null, warInjury: r?.war_injury ?? null,
    pregnant, dueDate, nursingSince: r?.nursing_since ?? null,
    pregnantNow: now, pregnancyMonth: now && dueDate ? pregnancyMonth(dueDate, t) : null, pregnancyOverdue: now && pregnancyOverdue(pregnant, dueDate, t), nursing: nursingActive(r?.nursing_since ?? null, t),
    needsReview: !!r?.needs_review, updatedAt: r?.updated_at ?? null,
  };
};
const hasHealthCase = (r: HealthRow) => !!(r.chronic_illness || r.disability || r.war_injury);

/** D31: facts behind the suggested priority, from what the registry already holds. */
export async function priorityFacts(env: Env, householdId: string): Promise<PriorityFacts> {
  const h = await householdDetail(env, householdId, true);
  const alive = allCards(h).filter((c) => c.vitalStatus === 'alive');
  const t = today();
  const health = await all<HealthRow>(env, `SELECT ph.* FROM person_health ph JOIN household_members hm ON hm.person_id = ph.person_id JOIN persons p ON p.id = ph.person_id
    WHERE hm.household_id = ? AND p.vital_status = 'alive'`, householdId);
  const st = await first<{ status: string }>(env, 'SELECT status FROM household_status WHERE household_id = ?', householdId);
  const pr = await readProfileRow(env, householdId);
  return {
    orphans: alive.filter((c) => isOrphan(c.orphanKind)).length, widows: alive.filter((c) => c.isWidow).length,
    living: st?.status ?? null, healthCases: health.filter(hasHealthCase).length, pregnant: health.filter((x) => pregnancyActive(!!x.pregnant, x.due_date, t)).length, nursing: health.filter((x) => nursingActive(x.nursing_since, t)).length,
    under5: alive.filter((c) => c.birthDate && ageOn(c.birthDate, t) < 6).length, members: alive.length, warDamage: pr?.war_damage ?? null,
  };
}

async function profileFor(env: Env, a: Actor, id: string, branchId: string): Promise<HouseholdProfile> {
  const p = await readProfileRow(env, id);
  const out: HouseholdProfile = {
    householdId: id, phonePrimary: p?.phone_primary ?? null, phoneSecondary: p?.phone_secondary ?? null, originArea: p?.origin_area ?? null,
    abroadCountry: p?.abroad_country ?? null, landmark: p?.landmark ?? null, warDamage: p?.war_damage ?? null, needsReview: !!p?.needs_review, updatedAt: p?.updated_at ?? null,
  };
  if (canReadNeeds(a, branchId)) out.admin = { priority: p?.priority ?? null, adminNotes: p?.admin_notes ?? null, suggested: suggestPriority(await priorityFacts(env, id)) };
  return out;
}

const campaignCols = `c.id, c.title, c.kind, c.date, c.place, c.branch_id, b.name AS branch_name, c.notes, c.status, c.created_at`;
type CampaignRow = { id: string; title: string; kind: string; date: string; place: string | null; branch_id: string | null; branch_name: string | null; notes: string | null; status: 'open' | 'closed'; created_at: string };
const toCampaign = (r: CampaignRow, counts: Campaign['counts']): Campaign => ({
  id: r.id, title: r.title, kind: r.kind, date: r.date, place: r.place, branchId: r.branch_id, branchName: r.branch_name, notes: r.notes, status: r.status, createdAt: r.created_at, counts,
});
/** Branch reps see family-wide campaigns too, but only their branch's recipients. */
function campaignVisible(a: Actor, branchId: string | null) {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return true;
  return a.role === 'branch_rep' && (branchId === null || branchId === a.branchId);
}
const recipientScope = (a: Actor) => (a.role === 'branch_rep' ? a.branchId : null);

async function loadCampaign(env: Env, id: string) {
  const r = await first<CampaignRow>(env, `SELECT ${campaignCols} FROM aid_campaigns c LEFT JOIN branches b ON b.id = c.branch_id WHERE c.id = ?`, id);
  if (!r) throw notFound('الحملة غير موجودة');
  return r;
}
async function campaignCounts(env: Env, id: string, branch: string | null): Promise<Campaign['counts']> {
  const r = await first<{ total: number; received: number; absent: number }>(env, `SELECT COUNT(*) AS total, COALESCE(SUM(r.status = 'received'), 0) AS received, COALESCE(SUM(r.status = 'absent'), 0) AS absent
    FROM aid_recipients r JOIN households h ON h.id = r.household_id WHERE r.campaign_id = ? AND (? IS NULL OR h.branch_id = ?)`, id, branch, branch);
  const total = r?.total ?? 0; const received = r?.received ?? 0; const absent = r?.absent ?? 0;
  return { total, received, absent, pending: total - received - absent };
}

// ======================= member-facing routes =======================
export const aid = new Hono<AppEnv>()
  .use('*', authed, active)
  .get('/households/:id/profile', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const branchId = await branchOfHousehold(c.env, id);
    if (!canSeeHouseholdDetails(a, branchId, id)) throw forbidden();
    return c.json(await profileFor(c.env, a, id, branchId));
  })
  .put('/households/:id/profile', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const branchId = await branchOfHousehold(c.env, id);
    if (!canEditRegistry(a, branchId) && !(await isHeadOf(c.env, a, id))) throw new ApiError(403, 'forbidden', 'رب الأسرة أو مندوب الفرع فقط يعدّل بيانات الأسرة');
    const p = parse(householdProfileSchema, await body(c.req.raw));
    await c.env.DB.batch([
      stmt(c.env, `INSERT INTO household_profile (household_id, phone_primary, phone_secondary, origin_area, abroad_country, landmark, war_damage, needs_review, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)
        ON CONFLICT(household_id) DO UPDATE SET phone_primary = excluded.phone_primary, phone_secondary = excluded.phone_secondary, origin_area = excluded.origin_area, abroad_country = excluded.abroad_country, landmark = excluded.landmark,
        war_damage = excluded.war_damage, needs_review = 0, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        id, p.phonePrimary, p.phoneSecondary, p.originArea, p.abroadCountry, p.landmark, p.warDamage, a.userId, nowIso()),
      auditStmt(c.env, a.userId, 'profile.update', 'household', id),
    ]);
    return c.json(await profileFor(c.env, a, id, branchId));
  })
  // D30: health. The head sees their own household; admins in scope see it with an audit entry.
  .get('/persons/:id/health', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const p = await personScope(c.env, id);
    const own = !!p.household_id && (await isHeadOf(c.env, a, p.household_id));
    if (!own && !canReadHealth(a, p.branch_id)) throw forbidden();
    if (!own) await audit(c.env, a.userId, 'health.view', 'person', id);
    return c.json(toHealth(await first<HealthRow>(c.env, 'SELECT * FROM person_health WHERE person_id = ?', id)));
  })
  // D34: aid requests from the head of household.
  .post('/aid-requests', async (c) => {
    const a = c.get('actor');
    if (!a.householdId || !(await isHeadOf(c.env, a, a.householdId))) throw new ApiError(403, 'forbidden', 'رب الأسرة فقط يرسل طلب مساعدة');
    const input = parse(aidRequestSchema, await body(c.req.raw));
    const open = await first<{ n: number }>(c.env, `SELECT COUNT(*) AS n FROM aid_requests WHERE household_id = ? AND status = 'pending'`, a.householdId);
    if ((open?.n ?? 0) >= 3) throw new ApiError(409, 'too_many', 'لديك ثلاثة طلبات قيد المراجعة. انتظر الرد عليها أولًا');
    const id = uid(); const branchId = await branchOfHousehold(c.env, a.householdId);
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO aid_requests (id, household_id, requested_by, type, description) VALUES (?,?,?,?,?)', id, a.householdId, a.userId, input.type, input.description),
      auditStmt(c.env, a.userId, 'aid_request.create', 'aid_request', id, { type: input.type }),
    ]);
    await notifyUsers(c.env, (p) => c.executionCtx.waitUntil(p), { sql: `SELECT id FROM users WHERE role = 'branch_rep' AND branch_id = ? AND status = 'active' AND deleted_at IS NULL`, params: [branchId] },
      { title: 'طلب مساعدة جديد', body: 'وصل طلب مساعدة من أسرة في فرعك.', kind: 'aid_request', refId: id });
    return c.json({ id, status: 'pending' }, 201);
  })
  // D46: up to three photos of documents (medical reports, damage) on a pending request, by the head who sent it.
  // Encrypted at rest, every view by someone else is audited, deleted 90 days after the request closes (scheduled job).
  .post('/aid-requests/:id/documents', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const r = await first<{ requested_by: string; status: string }>(c.env, 'SELECT requested_by, status FROM aid_requests WHERE id = ?', id);
    if (!r || r.requested_by !== a.userId) throw notFound('الطلب غير موجود');
    if (r.status !== 'pending') throw new ApiError(409, 'already_decided', 'لا تُضاف وثائق بعد الرد على الطلب');
    const n = await first<{ n: number }>(c.env, `SELECT COUNT(*) AS n FROM media WHERE kind = 'aid_doc' AND ref_id = ? AND deleted_at IS NULL`, id);
    if ((n?.n ?? 0) >= AID_DOCS_MAX) throw new ApiError(409, 'too_many', `الحد ${AID_DOCS_MAX} وثائق لكل طلب`);
    const mediaId = await putMedia(c.env, c.req.raw, 'aid_doc', id, a.userId);
    await audit(c.env, a.userId, 'aid_doc.add', 'aid_request', id);
    return c.json({ mediaId }, 201);
  })
  .delete('/aid-requests/:id/documents/:mediaId', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const r = await first<{ requested_by: string; status: string }>(c.env, 'SELECT requested_by, status FROM aid_requests WHERE id = ?', id);
    if (!r || r.requested_by !== a.userId) throw notFound('الطلب غير موجود');
    if (r.status !== 'pending') throw new ApiError(409, 'already_decided', 'لا تُحذف الوثائق بعد الرد على الطلب');
    const m = await first(c.env, `SELECT 1 FROM media WHERE id = ? AND kind = 'aid_doc' AND ref_id = ? AND deleted_at IS NULL`, c.req.param('mediaId'), id);
    if (!m) throw notFound('الوثيقة غير موجودة');
    await removeMedia(c.env, [c.req.param('mediaId')]);
    await audit(c.env, a.userId, 'aid_doc.remove', 'aid_request', id);
    return c.json({ ok: true });
  })
  .get('/my-aid', async (c) => {
    const a = c.get('actor');
    const out: MyAid = { campaigns: [], requests: [] };
    if (!a.householdId) return c.json(out);
    out.campaigns = await all(c.env, `SELECT c.id, c.title, c.kind, c.date, c.place, r.status, c.status AS campaignStatus FROM aid_recipients r JOIN aid_campaigns c ON c.id = r.campaign_id
      WHERE r.household_id = ? ORDER BY c.date DESC LIMIT 50`, a.householdId);
    // Request texts can be personal: only the head who sends them sees them.
    if (await isHeadOf(c.env, a, a.householdId)) {
      out.requests = withDocs(await all<AidRequest & { docs: string | null }>(c.env, `SELECT id, household_id AS householdId, type, description, status, response, created_at AS createdAt, decided_at AS decidedAt, ${DOCS_SQL('aid_requests.id')} AS docs
        FROM aid_requests WHERE household_id = ? ORDER BY created_at DESC LIMIT 50`, a.householdId));
    }
    return c.json(out);
  })
  // D35: in-app notifications.
  .get('/notifications', async (c) => {
    const u = c.get('actor').userId;
    const items = await all<AppNotification>(c.env, 'SELECT id, title, body, kind, ref_id AS refId, created_at AS createdAt, read_at AS readAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', u);
    const unread = await first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', u);
    return c.json({ items, unread: unread?.n ?? 0 });
  })
  .post('/notifications/read', async (c) => {
    await run(c.env, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', nowIso(), c.get('actor').userId);
    return c.json({ ok: true });
  });

// ======================= admin routes =======================
export const aidAdmin = new Hono<AppEnv>()
  .use('*', authed, active)
  .put('/households/:id/priority', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const branchId = await branchOfHousehold(c.env, id);
    if (!canEditRegistry(a, branchId)) throw forbidden();
    const input = parse(householdAdminSchema, await body(c.req.raw));
    await c.env.DB.batch([
      stmt(c.env, `INSERT INTO household_profile (household_id, priority, admin_notes, updated_by, updated_at) VALUES (?,?,?,?,?)
        ON CONFLICT(household_id) DO UPDATE SET priority = excluded.priority, admin_notes = excluded.admin_notes, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        id, input.priority, input.adminNotes, a.userId, nowIso()),
      auditStmt(c.env, a.userId, 'priority.update', 'household', id, { priority: input.priority }),
    ]);
    return c.json(await profileFor(c.env, a, id, branchId));
  })
  .put('/persons/:id/health', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const p = await personScope(c.env, id);
    if (!p.branch_id || !canEditHealth(a, p.branch_id)) throw forbidden();
    const h = parse(personHealthSchema, await body(c.req.raw));
    if (h.pregnant && (p.gender !== 'f' || p.vital_status !== 'alive')) throw new ApiError(400, 'validation', 'تحقق من الحقول المظللة', { pregnant: 'الحمل يُسجَّل للنساء فقط' });
    if (h.nursingSince && (p.gender !== 'f' || p.vital_status !== 'alive')) throw new ApiError(400, 'validation', 'تحقق من الحقول المظللة', { nursingSince: 'الرضاعة تُسجَّل للنساء فقط' });
    // D72: a due date only with a pregnancy, and within a real one; the baby's birth date in the past two years.
    const t = today(); const dueDate = h.pregnant ? h.dueDate : null;
    if (dueDate && (dueDate < addDaysIso(t, -PREGNANCY_GRACE_DAYS) || dueDate > addMonthsIso(t, 9))) throw new ApiError(400, 'validation', 'تحقق من الحقول المظللة', { dueDate: 'موعد الولادة غير معقول' });
    if (h.nursingSince && (h.nursingSince > t || h.nursingSince < addMonthsIso(t, -NURSING_MONTHS))) throw new ApiError(400, 'validation', 'تحقق من الحقول المظللة', { nursingSince: 'تاريخ ولادة الطفل يكون خلال آخر سنتين' });
    const empty = !h.chronicIllness && !h.disability && !h.warInjury && !h.pregnant && !h.nursingSince;
    await c.env.DB.batch([
      empty ? stmt(c.env, 'DELETE FROM person_health WHERE person_id = ?', id)
        : stmt(c.env, `INSERT INTO person_health (person_id, chronic_illness, disability, war_injury, pregnant, due_date, nursing_since, needs_review, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)
          ON CONFLICT(person_id) DO UPDATE SET chronic_illness = excluded.chronic_illness, disability = excluded.disability, war_injury = excluded.war_injury, pregnant = excluded.pregnant,
          due_date = excluded.due_date, nursing_since = excluded.nursing_since, needs_review = 0, updated_by = excluded.updated_by, updated_at = excluded.updated_at`, id, h.chronicIllness, h.disability, h.warInjury, h.pregnant ? 1 : 0, dueDate, h.nursingSince, a.userId, nowIso()),
      auditStmt(c.env, a.userId, 'health.update', 'person', id), // values are never written to the audit log
    ]);
    return c.json(toHealth(await first<HealthRow>(c.env, 'SELECT * FROM person_health WHERE person_id = ?', id)));
  })

  // ---------- aid requests ----------
  .get('/aid-requests', async (c) => {
    const a = c.get('actor');
    if (!canReadAid(a, a.branchId)) throw forbidden();
    const scope = recipientScope(a); const status = c.req.query('status') ?? 'open';
    const st = status === 'all' ? null : status === 'open' ? ['pending', 'approved'] : [status];
    const rows = await all<AidRequest & { docs: string | null }>(c.env, `SELECT r.id, r.household_id AS householdId, r.type, r.description, r.status, r.response, r.created_at AS createdAt, r.decided_at AS decidedAt,
        p.full_name AS headName, b.name AS branchName, ${DOCS_SQL('r.id')} AS docs
      FROM aid_requests r JOIN households h ON h.id = r.household_id JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id
      WHERE (? IS NULL OR h.branch_id = ?) ${st ? `AND r.status IN (${st.map(() => '?').join(',')})` : ''} ORDER BY r.created_at DESC LIMIT 200`, scope, scope, ...(st ?? []));
    return c.json(withDocs(rows));
  })
  .post('/aid-requests/:id/decide', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const r = await first<{ household_id: string; status: string; requested_by: string }>(c.env, 'SELECT household_id, status, requested_by FROM aid_requests WHERE id = ?', id);
    if (!r) throw notFound('الطلب غير موجود');
    if (!canEditRegistry(a, await branchOfHousehold(c.env, r.household_id))) throw forbidden();
    if (r.status === 'rejected' || r.status === 'done') throw new ApiError(409, 'already_decided', 'تم إغلاق هذا الطلب');
    const input = parse(aidRequestDecideSchema, await body(c.req.raw));
    await c.env.DB.batch([
      stmt(c.env, 'UPDATE aid_requests SET status = ?, response = ?, decided_by = ?, decided_at = ? WHERE id = ?', input.status, input.response, a.userId, nowIso(), id),
      auditStmt(c.env, a.userId, `aid_request.${input.status}`, 'aid_request', id),
    ]);
    const word = { approved: 'تمت الموافقة على طلب المساعدة', rejected: 'تم الرد على طلب المساعدة', done: 'تم تنفيذ طلب المساعدة' }[input.status];
    await notifyUsers(c.env, (p) => c.executionCtx.waitUntil(p), { sql: 'SELECT ? AS id', params: [r.requested_by] }, { title: word, body: input.response ?? '', kind: 'aid_request', refId: id });
    return c.json({ ok: true });
  })

  // ---------- campaigns ----------
  .get('/aid/campaigns', async (c) => {
    const a = c.get('actor');
    if (!canReadAid(a, a.branchId)) throw forbidden();
    const rep = a.role === 'branch_rep';
    const rows = await all<CampaignRow>(c.env, `SELECT ${campaignCols} FROM aid_campaigns c LEFT JOIN branches b ON b.id = c.branch_id
      WHERE (? = 0 OR c.branch_id IS NULL OR c.branch_id = ?) ORDER BY c.status = 'closed', c.date DESC LIMIT 100`, rep ? 1 : 0, a.branchId);
    const out: Campaign[] = [];
    for (const r of rows) out.push(toCampaign(r, await campaignCounts(c.env, r.id, recipientScope(a))));
    return c.json(out);
  })
  .post('/aid/campaigns', async (c) => {
    const a = c.get('actor'); const input = parse(campaignSchema, await body(c.req.raw));
    if (!canManageAid(a, input.branchId)) throw new ApiError(403, 'forbidden', a.role === 'branch_rep' ? 'اختر فرعك للحملة' : 'ليس لديك صلاحية لهذا الإجراء');
    if (input.branchId && !(await first(c.env, 'SELECT 1 FROM branches WHERE id = ? AND archived_at IS NULL', input.branchId))) throw notFound('الفرع غير موجود');
    const id = uid();
    await c.env.DB.batch([
      stmt(c.env, 'INSERT INTO aid_campaigns (id, title, kind, date, place, branch_id, notes, created_by) VALUES (?,?,?,?,?,?,?,?)', id, input.title, input.kind, input.date, input.place, input.branchId, input.notes, a.userId),
      auditStmt(c.env, a.userId, 'campaign.create', 'aid_campaign', id),
    ]);
    return c.json({ id }, 201);
  })
  .get('/aid/campaigns/:id', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id'));
    if (!campaignVisible(a, r.branch_id)) throw forbidden();
    const scope = recipientScope(a);
    const recipients = await all<CampaignDetail['recipients'][number]>(c.env, `SELECT r.household_id AS householdId, p.full_name AS headName, b.name AS branchName, r.status, r.note, r.notified_at AS notifiedAt,
        r.marked_at AS markedAt, mp.full_name AS markedByName, pr.priority
      FROM aid_recipients r JOIN households h ON h.id = r.household_id JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id
      LEFT JOIN household_profile pr ON pr.household_id = h.id LEFT JOIN users mu ON mu.id = r.marked_by LEFT JOIN persons mp ON mp.id = mu.person_id
      WHERE r.campaign_id = ? AND (? IS NULL OR h.branch_id = ?) ORDER BY b.name, p.full_name`, r.id, scope, scope);
    const detail: CampaignDetail = { ...toCampaign(r, await campaignCounts(c.env, r.id, scope)), recipients };
    return c.json(detail);
  })
  .patch('/aid/campaigns/:id', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id'));
    if (!canManageAid(a, r.branch_id)) throw forbidden();
    const input = parse(campaignUpdateSchema, await body(c.req.raw));
    await c.env.DB.batch([stmt(c.env, 'UPDATE aid_campaigns SET status = ? WHERE id = ?', input.status, r.id), auditStmt(c.env, a.userId, `campaign.${input.status === 'closed' ? 'close' : 'reopen'}`, 'aid_campaign', r.id)]);
    return c.json({ ok: true });
  })
  .post('/aid/campaigns/:id/recipients', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id'));
    if (!canManageAid(a, r.branch_id)) throw forbidden();
    if (r.status === 'closed') throw new ApiError(409, 'closed', 'الحملة مغلقة');
    const input = parse(addRecipientsSchema, await body(c.req.raw));
    let ids: string[];
    if (input.householdIds) {
      ids = [];
      for (let i = 0; i < input.householdIds.length; i += 90) {
        const chunk = input.householdIds.slice(i, i + 90);
        ids.push(...(await all<{ id: string }>(c.env, `SELECT id FROM households WHERE id IN (${chunk.map(() => '?').join(',')}) AND (? IS NULL OR branch_id = ?)`, ...chunk, r.branch_id, r.branch_id)).map((x) => x.id));
      }
    } else {
      const sel = householdFilterSql(input.filter!, r.branch_id);
      ids = (await all<{ id: string }>(c.env, sel.sql, ...sel.params)).map((x) => x.id);
    }
    // 40 rows × 2 params per statement stays under D1's bound-parameter limit.
    const batch: D1PreparedStatement[] = [];
    for (let i = 0; i < ids.length; i += 40) {
      const chunk = ids.slice(i, i + 40);
      batch.push(stmt(c.env, `INSERT OR IGNORE INTO aid_recipients (campaign_id, household_id) VALUES ${chunk.map(() => '(?, ?)').join(',')}`, ...chunk.flatMap((h) => [r.id, h])));
    }
    batch.push(auditStmt(c.env, a.userId, 'campaign.recipients', 'aid_campaign', r.id, { matched: ids.length, by: input.householdIds ? 'list' : 'filter' }));
    await c.env.DB.batch(batch);
    return c.json({ matched: ids.length, counts: await campaignCounts(c.env, r.id, null) });
  })
  .delete('/aid/campaigns/:id/recipients/:hid', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id'));
    if (!canManageAid(a, r.branch_id)) throw forbidden();
    if (r.status === 'closed') throw new ApiError(409, 'closed', 'الحملة مغلقة');
    const res = await run(c.env, `DELETE FROM aid_recipients WHERE campaign_id = ? AND household_id = ? AND status = 'pending'`, r.id, c.req.param('hid'));
    if (!res.meta.changes) throw new ApiError(409, 'not_pending', 'لا يمكن حذف أسرة استلمت أو سُجل غيابها');
    await audit(c.env, a.userId, 'campaign.recipient.remove', 'aid_campaign', r.id);
    return c.json({ ok: true });
  })
  // A rep marks their branch's households at a family-wide distribution, too.
  .patch('/aid/campaigns/:id/recipients/:hid', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id')); const hid = c.req.param('hid');
    if (r.status === 'closed') throw new ApiError(409, 'closed', 'الحملة مغلقة');
    const branchId = await branchOfHousehold(c.env, hid);
    if (!canManageAid(a, r.branch_id) && !canEditRegistry(a, branchId)) throw forbidden();
    const input = parse(recipientUpdateSchema, await body(c.req.raw));
    const res = await run(c.env, 'UPDATE aid_recipients SET status = ?, note = ?, marked_by = ?, marked_at = ? WHERE campaign_id = ? AND household_id = ?', input.status, input.note, a.userId, nowIso(), r.id, hid);
    if (!res.meta.changes) throw notFound('الأسرة ليست في هذه الحملة');
    await audit(c.env, a.userId, 'campaign.mark', 'aid_campaign', r.id, { status: input.status });
    return c.json({ ok: true });
  })
  .post('/aid/campaigns/:id/notify', async (c) => {
    const a = c.get('actor'); const r = await loadCampaign(c.env, c.req.param('id'));
    if (!canManageAid(a, r.branch_id)) throw forbidden();
    if (r.status === 'closed') throw new ApiError(409, 'closed', 'الحملة مغلقة');
    const households: Selector = { sql: `SELECT household_id FROM aid_recipients WHERE campaign_id = ? AND status = 'pending'`, params: [r.id] };
    const users = await notifyUsers(c.env, (p) => c.executionCtx.waitUntil(p), usersOfHouseholds(households),
      { title: `${AID_KIND_LABELS[r.kind as keyof typeof AID_KIND_LABELS] ?? 'مساعدة'}: ${r.title}`, body: `الموعد ${r.date}${r.place ? ` في ${r.place}` : ''}.${r.notes ? ` ${r.notes}` : ''}`, kind: 'campaign', refId: r.id });
    const res = await run(c.env, `UPDATE aid_recipients SET notified_at = ? WHERE campaign_id = ? AND status = 'pending'`, nowIso(), r.id);
    await audit(c.env, a.userId, 'campaign.notify', 'aid_campaign', r.id, { households: res.meta.changes, users });
    return c.json({ households: res.meta.changes, users });
  })

  // ---------- D35: targeted notification ----------
  .post('/notify', async (c) => {
    const a = c.get('actor'); const input = parse(notifySchema, await body(c.req.raw)); const au = input.audience;
    let users: Selector;
    if (au.kind === 'all') {
      if (a.role !== 'high_committee') throw forbidden();
      users = { sql: `SELECT id FROM users WHERE status = 'active' AND deleted_at IS NULL`, params: [] };
    } else if (au.kind === 'branch') {
      if (!canNotify(a, au.branchId)) throw forbidden();
      users = { sql: `SELECT id FROM users WHERE status = 'active' AND deleted_at IS NULL AND branch_id = ?`, params: [au.branchId] };
    } else if (au.kind === 'households') {
      const branches = new Set<string>();
      for (let i = 0; i < au.householdIds.length; i += 90) {
        const chunk = au.householdIds.slice(i, i + 90);
        (await all<{ branch_id: string }>(c.env, `SELECT DISTINCT branch_id FROM households WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk)).forEach((x) => branches.add(x.branch_id));
      }
      if (!branches.size || [...branches].some((b) => !canNotify(a, b))) throw forbidden();
      if (au.householdIds.length > 90) throw new ApiError(400, 'validation', 'اختر 90 أسرة على الأكثر، أو استعمل التصفية');
      users = usersOfHouseholds({ sql: `SELECT id FROM households WHERE id IN (${au.householdIds.map(() => '?').join(',')})`, params: au.householdIds });
    } else if (au.kind === 'campaign') {
      const r = await loadCampaign(c.env, au.campaignId);
      if (!canManageAid(a, r.branch_id)) throw forbidden();
      users = usersOfHouseholds({ sql: 'SELECT household_id FROM aid_recipients WHERE campaign_id = ?', params: [r.id] });
    } else {
      const forced = a.role === 'branch_rep' ? a.branchId : null;
      if (a.role === 'branch_rep' ? !a.branchId : a.role !== 'high_committee') throw forbidden();
      if (forced && au.filter.branchId && au.filter.branchId !== forced) throw forbidden();
      users = usersOfHouseholds(householdFilterSql(au.filter, forced));
    }
    const n = await notifyUsers(c.env, (p) => c.executionCtx.waitUntil(p), users, { title: input.title, body: input.body, kind: 'notice', refId: null });
    await audit(c.env, a.userId, 'notify.send', 'notification', null, { audience: au.kind, users: n });
    return c.json({ users: n });
  })

  // ---------- D33: data completeness ----------
  .get('/completeness', async (c) => {
    const a = c.get('actor');
    if (!canReadNeeds(a, a.branchId)) throw forbidden();
    const scope = a.role === 'branch_rep' ? a.branchId : (c.req.query('branchId') || null);
    const rows = await all<{ id: string; head_name: string | null; branch_name: string; members: number; has_phone: number; has_status: number; missing_birth: number; review: number }>(c.env,
      `SELECT h.id, p.full_name AS head_name, b.name AS branch_name,
        (SELECT COUNT(*) FROM household_members hm WHERE hm.household_id = h.id) AS members,
        (pr.phone_primary IS NOT NULL) AS has_phone, (s.household_id IS NOT NULL) AS has_status,
        (SELECT COUNT(*) FROM household_members hm JOIN persons x ON x.id = hm.person_id WHERE hm.household_id = h.id AND x.vital_status = 'alive' AND x.birth_date IS NULL) AS missing_birth,
        (COALESCE(pr.needs_review, 0) + (SELECT COUNT(*) FROM person_health ph JOIN household_members hm ON hm.person_id = ph.person_id WHERE hm.household_id = h.id AND ph.needs_review = 1)) AS review
      FROM households h JOIN branches b ON b.id = h.branch_id LEFT JOIN persons p ON p.id = h.head_person_id
      LEFT JOIN household_profile pr ON pr.household_id = h.id LEFT JOIN household_status s ON s.household_id = h.id
      WHERE (? IS NULL OR h.branch_id = ?) ORDER BY b.name, p.full_name LIMIT 5000`, scope, scope);
    const want = c.req.query('missing');
    const out: Completeness = { total: rows.length, complete: 0, missingPhone: 0, missingStatus: 0, missingBirth: 0, needsReview: 0, rows: [] };
    for (const r of rows) {
      const missing: Completeness['rows'][number]['missing'] = [];
      if (!r.has_phone) { missing.push('phone'); out.missingPhone++; }
      if (!r.has_status) { missing.push('status'); out.missingStatus++; }
      if (r.missing_birth) { missing.push('birth'); out.missingBirth++; }
      if (r.review) { missing.push('review'); out.needsReview++; }
      if (!missing.length) { out.complete++; continue; }
      if (want && !missing.includes(want as never)) continue;
      if (out.rows.length < 500) out.rows.push({ householdId: r.id, headName: r.head_name, branchName: r.branch_name, members: r.members, missing });
    }
    return c.json(out);
  })

  // ---------- D36: printable family file ----------
  .get('/households/:id/file', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canPrintFamilyFile(a)) throw forbidden();
    const branchId = await branchOfHousehold(c.env, id);
    const household = await householdDetail(c.env, id, true);
    const ids = allCards(household).map((x) => x.id);
    const health: Record<string, PersonHealth> = {}; const occupations: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90); const q = chunk.map(() => '?').join(',');
      (await all<HealthRow>(c.env, `SELECT * FROM person_health WHERE person_id IN (${q})`, ...chunk)).forEach((r) => { health[r.person_id] = toHealth(r); });
      (await all<{ id: string; occupation: string }>(c.env, `SELECT id, occupation FROM persons WHERE occupation IS NOT NULL AND id IN (${q})`, ...chunk)).forEach((r) => { occupations[r.id] = r.occupation; });
    }
    const file: FamilyFile = { generatedAt: nowIso(), household, profile: await profileFor(c.env, a, id, branchId), status: await readStatus(c.env, id), health, occupations };
    await audit(c.env, a.userId, 'household.file', 'household', id);
    return c.json(file);
  });
