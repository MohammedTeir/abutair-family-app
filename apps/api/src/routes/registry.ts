import { Hono } from 'hono';
import { canSeeHouseholdDetails, canReadNationalId, canEditRegistry, changeRequestSchema, isAdminRole, type HouseholdDetail, type PersonCard } from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, parse, today, uid } from '../lib/http';
import { all, first, run, audit } from '../lib/db';
import { authed, active } from '../lib/auth';
import { loadFacts, loadSideFacts, toCard, listOrphans } from '../lib/registry';
import { decryptField } from '../lib/crypto';
import { checkParentLink, searchParents } from '../lib/lineage';
import { nameKey, nameKeySql } from '../lib/names';

const maxAge = (env: Env) => Number(env.ORPHAN_MAX_AGE || 18);

export async function householdDetail(env: Env, householdId: string, full: boolean): Promise<HouseholdDetail> {
  const h = await first<{ id: string; branch_id: string; branch_name: string; head_person_id: string | null }>(env,
    'SELECT h.id, h.branch_id, b.name AS branch_name, h.head_person_id FROM households h JOIN branches b ON b.id = h.branch_id WHERE h.id = ?', householdId);
  if (!h) throw notFound('الأسرة غير موجودة');
  const rows = await loadFacts(env, 'WHERE hm.household_id = ? ORDER BY p.birth_date', householdId);
  const side = await loadSideFacts(env, rows.map((r) => r.id));
  const t = today();
  const strip = (c: PersonCard): PersonCard => (full ? c : { ...c, birthDate: null, deathDate: null, orphanKind: null, isWidow: false, sponsored: null });
  const cards = rows.map((r) => ({ r, card: strip(toCard(r, side, t, maxAge(env), full)) }));
  const houses = await all<{ id: string; mother_person_id: string | null; mother_name: string | null }>(env,
    'SELECT ho.id, ho.mother_person_id, p.full_name AS mother_name FROM houses ho LEFT JOIN persons p ON p.id = ho.mother_person_id WHERE ho.household_id = ? ORDER BY ho.created_at', householdId);
  const head = cards.find((x) => x.r.id === h.head_person_id)?.card ?? null;
  const inHouse = new Set<string>();
  const houseList = houses.map((ho) => {
    const members = cards.filter((x) => x.r.house_id === ho.id && x.r.id !== h.head_person_id).map((x) => x.card);
    members.forEach((m) => inHouse.add(m.id));
    return { id: ho.id, motherId: ho.mother_person_id, motherName: ho.mother_name, members };
  });
  const others = cards.filter((x) => x.r.id !== h.head_person_id && !inHouse.has(x.r.id)).map((x) => x.card);
  return { id: h.id, branchId: h.branch_id, branchName: h.branch_name, head, houses: houseList, others, detailLevel: full ? 'full' : 'names' };
}

export const registry = new Hono<AppEnv>()
  .use('*', authed, active)
  // D49: the holding branch («بلا فرع») is listed for the high committee only.
  .get('/branches', async (c) => {
    const hc = c.get('actor').role === 'high_committee';
    const rows = await all<{ id: string; name: string; households: number; is_holding: number }>(c.env,
      `SELECT b.id, b.name, b.is_holding, (SELECT COUNT(*) FROM households h WHERE h.branch_id = b.id) AS households FROM branches b WHERE b.archived_at IS NULL ${hc ? '' : 'AND b.is_holding = 0'} ORDER BY b.is_holding, b.name`);
    return c.json(rows.map(({ is_holding, ...r }) => ({ ...r, isHolding: !!is_holding })));
  })
  .get('/branches/:id/households', async (c) => {
    const a = c.get('actor'); const branchId = c.req.param('id');
    const showCounts = canSeeHouseholdDetails(a, branchId);
    const rows = await all<{ id: string; headName: string | null; members: number; needsReview: number }>(c.env,
      `SELECT h.id, p.full_name AS headName, (SELECT COUNT(*) FROM household_members hm WHERE hm.household_id = h.id) AS members,
       CASE WHEN hp.household_id IS NULL OR hp.phone_primary IS NULL OR hp.phone_primary = '' OR hs.household_id IS NULL OR p.birth_date IS NULL THEN 1 ELSE 0 END AS needsReview
       FROM households h LEFT JOIN persons p ON p.id = h.head_person_id LEFT JOIN household_profile hp ON hp.household_id = h.id LEFT JOIN household_status hs ON hs.household_id = h.id
       WHERE h.branch_id = ? ORDER BY p.full_name`, branchId);
    let orphanCount = new Map<string, number>();
    if (showCounts) {
      const orphans = await listOrphans(c.env, today(), maxAge(c.env), branchId);
      orphanCount = orphans.reduce((m, o) => m.set(o.householdId ?? '', (m.get(o.householdId ?? '') ?? 0) + 1), new Map<string, number>());
    }
    return c.json(rows.map((r) => ({ id: r.id, headName: r.headName ?? '—', members: r.members, needsReview: showCounts ? !!r.needsReview : undefined, orphans: showCounts ? orphanCount.get(r.id) ?? 0 : null })));
  })
  .get('/households/:id', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const h = await first<{ branch_id: string }>(c.env, 'SELECT branch_id FROM households WHERE id = ?', id);
    if (!h) throw notFound('الأسرة غير موجودة');
    const full = canSeeHouseholdDetails(a, h.branch_id, id);
    if (full && a.householdId !== id) await audit(c.env, a.userId, 'household.view', 'household', id);
    return c.json(await householdDetail(c.env, id, full));
  })
  .get('/my-household', async (c) => {
    const a = c.get('actor');
    if (!a.householdId) return c.json(null);
    return c.json(await householdDetail(c.env, a.householdId, true));
  })
  .get('/persons/:id', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const [r] = await loadFacts(c.env, 'WHERE p.id = ?', id);
    if (!r) throw notFound('الشخص غير موجود');
    const full = r.branch_id ? canSeeHouseholdDetails(a, r.branch_id, r.household_id ?? undefined) : isAdminRole(a.role);
    if (!full) return c.json({ id: r.id, fullName: r.full_name, branchName: r.branch_name, householdId: r.household_id, photoId: (await first<{ photo_id: string | null }>(c.env, 'SELECT photo_id FROM persons WHERE id = ?', id))?.photo_id ?? null, detailLevel: 'names' });
    const side = await loadSideFacts(c.env, [id]);
    const ach = await first<{ education_level: string | null; major: string | null; quran_hafiz: number; tawjihi_year: number | null; tawjihi_avg_x10: number | null; occupation: string | null; photo_id: string | null; notes: string | null }>(c.env,
      'SELECT education_level, major, quran_hafiz, tawjihi_year, tawjihi_avg_x10, occupation, photo_id, notes FROM persons WHERE id = ?', id);
    // D71: the person's notes (from the old system's relation, or written by the committee) go only to those who edit them.
    const editor = a.role === 'high_committee' || (!!r.branch_id && canEditRegistry(a, r.branch_id));
    const achievements = { educationLevel: ach?.education_level ?? null, major: ach?.major ?? null, quranHafiz: !!ach?.quran_hafiz, tawjihiYear: ach?.tawjihi_year ?? null, tawjihiAvg: ach?.tawjihi_avg_x10 != null ? ach.tawjihi_avg_x10 / 10 : null };
    const parents = await first<{ father_name: string | null; mother_name: string | null; father_id: string | null; mother_id: string | null; has_id: number }>(c.env,
      `SELECT p.father_id, p.mother_id, f.full_name AS father_name, m.full_name AS mother_name, p.national_id_enc IS NOT NULL AS has_id FROM persons p LEFT JOIN persons f ON f.id = p.father_id LEFT JOIN persons m ON m.id = p.mother_id WHERE p.id = ?`, id);
    const marriages = await all(c.env, `SELECT mr.id, mr.status, mr.start_date AS startDate, mr.end_date AS endDate, CASE WHEN mr.husband_id = ? THEN w.full_name ELSE hu.full_name END AS spouseName,
      CASE WHEN mr.husband_id = ? THEN mr.wife_id ELSE mr.husband_id END AS spouseId FROM marriages mr JOIN persons hu ON hu.id = mr.husband_id JOIN persons w ON w.id = mr.wife_id WHERE mr.husband_id = ? OR mr.wife_id = ? ORDER BY mr.start_date`, id, id, id, id);
    return c.json({ ...toCard(r, side, today(), maxAge(c.env), true), branchName: r.branch_name, householdId: r.household_id, branchId: r.branch_id,
      fatherId: parents?.father_id, fatherName: parents?.father_name, motherId: parents?.mother_id, motherName: parents?.mother_name,
      hasNationalId: !!parents?.has_id && canReadNationalId(a), marriages, achievements, occupation: ach?.occupation ?? null, photoId: ach?.photo_id ?? null, ...(editor ? { notes: ach?.notes ?? null } : {}), detailLevel: 'full' });
  })
  .get('/persons/:id/national-id', async (c) => {
    const a = c.get('actor');
    if (!canReadNationalId(a)) throw forbidden();
    const r = await first<{ national_id_enc: string | null }>(c.env, 'SELECT national_id_enc FROM persons WHERE id = ?', c.req.param('id'));
    if (!r?.national_id_enc) throw notFound('لا يوجد رقم هوية مسجل');
    await audit(c.env, a.userId, 'national_id.read', 'person', c.req.param('id'));
    return c.json({ nationalId: await decryptField(r.national_id_enc, c.env.ID_ENC_KEY) });
  })
  .get('/directory', async (c) => {
    const q = (c.req.query('q') ?? '').trim();
    if (q.length < 2) return c.json([]);
    return c.json(await all(c.env, `SELECT p.id AS personId, p.full_name AS fullName, b.name AS branchName, hm.household_id AS householdId,
      (SELECT u.id FROM users u WHERE u.person_id = p.id AND u.status = 'active' AND u.deleted_at IS NULL) AS userId
      FROM persons p JOIN household_members hm ON hm.person_id = p.id JOIN households h ON h.id = hm.household_id JOIN branches b ON b.id = h.branch_id
      WHERE ${nameKeySql('p.full_name')} LIKE ? AND p.vital_status = 'alive' ORDER BY p.full_name LIMIT 50`, `%${nameKey(q)}%`));
  })
  .get('/people', async (c) => {
    // Active app users, for starting a chat (names + branch only).
    const q = (c.req.query('q') ?? '').trim();
    return c.json(await all(c.env, `SELECT u.id AS userId, COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = u.id ORDER BY created_at DESC LIMIT 1)) AS fullName, b.name AS branchName
      FROM users u LEFT JOIN persons p ON p.id = u.person_id LEFT JOIN branches b ON b.id = u.branch_id
      WHERE u.status = 'active' AND u.deleted_at IS NULL AND u.id != ? AND (? = '' OR ${nameKeySql('fullName')} LIKE ?) ORDER BY fullName LIMIT 50`, c.get('actor').userId, q, `%${nameKey(q)}%`));
  })
  .post('/change-requests', async (c) => {
    const a = c.get('actor');
    if (!a.householdId) throw new ApiError(400, 'no_household', 'حسابك غير مرتبط بأسرة بعد');
    const head = await first<{ head_person_id: string | null }>(c.env, 'SELECT head_person_id FROM households WHERE id = ?', a.householdId);
    if (head?.head_person_id !== a.personId && a.role !== 'head') throw new ApiError(403, 'forbidden', 'رب الأسرة فقط يرسل طلبات التعديل');
    const input = parse(changeRequestSchema, await body(c.req.raw));
    // Every person referenced must belong to this household.
    const refs = [('personId' in input.payload ? input.payload.personId : null), ('motherId' in input.payload ? input.payload.motherId : null)].filter(Boolean) as string[];
    for (const pid of refs) {
      if (!(await first(c.env, 'SELECT 1 FROM household_members WHERE person_id = ? AND household_id = ?', pid, a.householdId))) throw forbidden();
    }
    if (input.kind === 'divorce' && !(await first(c.env, 'SELECT 1 FROM marriages WHERE id = ? AND husband_id = ?', input.payload.marriageId, head?.head_person_id))) throw forbidden();
    // D48: check the link now so the head hears at once; the rep's approval checks it again.
    if (input.kind === 'link_parent') await checkParentLink(c.env, input.payload.personId, input.payload.role, input.payload.parentId);
    const id = uid();
    await run(c.env, 'INSERT INTO change_requests (id, household_id, requested_by, kind, payload) VALUES (?,?,?,?,?)', id, a.householdId, a.userId, input.kind, JSON.stringify(input.payload));
    await audit(c.env, a.userId, 'change_request.create', 'change_request', id, { kind: input.kind });
    return c.json({ id, status: 'pending' }, 201);
  })
  // D48: the head's parent picker. Names and branch only (no birth dates or vital status, which stay with the reps).
  .get('/parent-candidates', async (c) => {
    const a = c.get('actor');
    if (!a.householdId) return c.json([]);
    const head = await first<{ head_person_id: string | null }>(c.env, 'SELECT head_person_id FROM households WHERE id = ?', a.householdId);
    if (head?.head_person_id !== a.personId && a.role !== 'head') throw forbidden();
    return c.json(await searchParents(c.env, (c.req.query('q') ?? '').trim(), c.req.query('gender') === 'f' ? 'f' : 'm', false));
  })
  .get('/my-requests', async (c) => c.json(await all(c.env,
    'SELECT id, kind, status, reason, created_at AS createdAt FROM change_requests WHERE requested_by = ? ORDER BY created_at DESC LIMIT 50', c.get('actor').userId)));
