import { orphanKind, isOrphan, isWidow, isSponsoredOn, endsWithinDays, ageOn, type VitalStatus, type MarriageLite, type SponsorshipLite, type PersonCard } from '@abutair/shared';
import type { Env } from '../env';
import { all } from './db';

export type FactRow = {
  id: string; full_name: string; gender: 'm' | 'f'; birth_date: string | null; vital_status: VitalStatus; death_date: string | null; is_family_member: number;
  father_status: VitalStatus | null; mother_status: VitalStatus | null; household_id: string | null; house_id: string | null; relation: string | null;
  branch_id: string | null; branch_name: string | null;
};

const FACTS_SQL = `SELECT p.id, p.full_name, p.gender, p.birth_date, p.vital_status, p.death_date, p.is_family_member,
  f.vital_status AS father_status, m.vital_status AS mother_status, hm.household_id, hm.house_id, hm.relation, COALESCE(h.branch_id, p.branch_id) AS branch_id, b.name AS branch_name
  FROM persons p
  LEFT JOIN household_members hm ON hm.person_id = p.id
  LEFT JOIN households h ON h.id = hm.household_id
  LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
  LEFT JOIN persons f ON f.id = p.father_id
  LEFT JOIN persons m ON m.id = p.mother_id`;

export async function loadFacts(env: Env, where = '', ...params: unknown[]) {
  return all<FactRow>(env, `${FACTS_SQL} ${where}`, ...params);
}

/** Marriages and sponsorships for a set of people, so cards can show widow / sponsored badges. */
export async function loadSideFacts(env: Env, personIds: string[]) {
  const marriages = new Map<string, MarriageLite[]>();
  const spons = new Map<string, SponsorshipLite[]>();
  for (let i = 0; i < personIds.length; i += 90) {
    const chunk = personIds.slice(i, i + 90);
    const q = chunk.map(() => '?').join(',');
    const ms = await all<{ wife_id: string; status: MarriageLite['status']; husband_status: VitalStatus; start_date: string | null }>(env,
      `SELECT mr.wife_id, mr.status, hu.vital_status AS husband_status, mr.start_date FROM marriages mr JOIN persons hu ON hu.id = mr.husband_id WHERE mr.wife_id IN (${q})`, ...chunk);
    for (const m of ms) (marriages.get(m.wife_id) ?? marriages.set(m.wife_id, []).get(m.wife_id)!).push({ status: m.status, husbandStatus: m.husband_status, startDate: m.start_date });
    const ss = await all<{ orphan_id: string; status: 'active' | 'ended'; start_date: string; end_date: string | null }>(env,
      `SELECT orphan_id, status, start_date, end_date FROM sponsorships WHERE orphan_id IN (${q})`, ...chunk);
    for (const s of ss) (spons.get(s.orphan_id) ?? spons.set(s.orphan_id, []).get(s.orphan_id)!).push({ status: s.status, startDate: s.start_date, endDate: s.end_date });
  }
  return { marriages, spons };
}

export function toCard(r: FactRow, side: Awaited<ReturnType<typeof loadSideFacts>>, today: string, maxAge: number, withSensitive: boolean): PersonCard {
  const kind = orphanKind({ birthDate: r.birth_date, vitalStatus: r.vital_status, fatherStatus: r.father_status, motherStatus: r.mother_status }, today, maxAge);
  return {
    id: r.id, fullName: r.full_name, gender: r.gender, birthDate: r.birth_date, vitalStatus: r.vital_status, deathDate: r.death_date,
    relation: r.relation, isFamilyMember: !!r.is_family_member,
    orphanKind: kind,
    isWidow: isWidow(r.gender, r.vital_status, side.marriages.get(r.id) ?? []),
    sponsored: withSensitive && isOrphan(kind) ? isSponsoredOn(side.spons.get(r.id) ?? [], today) : null,
  };
}

export type CensusAgg = { households: number; people: number; widows: number; orphans: number; unsponsored: number; endingSoon: number };
export async function computeCensus(env: Env, today: string, maxAge: number, branchId?: string) {
  const rows = await loadFacts(env, branchId ? 'WHERE h.branch_id = ?' : 'WHERE hm.household_id IS NOT NULL', ...(branchId ? [branchId] : []));
  const side = await loadSideFacts(env, rows.map((r) => r.id));
  const byBranch = new Map<string, { id: string; name: string; hh: Set<string> } & CensusAgg>();
  for (const r of rows) {
    if (!r.branch_id) continue;
    let b = byBranch.get(r.branch_id);
    if (!b) byBranch.set(r.branch_id, (b = { id: r.branch_id, name: r.branch_name ?? '', hh: new Set(), households: 0, people: 0, widows: 0, orphans: 0, unsponsored: 0, endingSoon: 0 }));
    if (r.household_id) b.hh.add(r.household_id);
    if (r.vital_status !== 'alive') continue;
    b.people++;
    if (isWidow(r.gender, r.vital_status, side.marriages.get(r.id) ?? [])) b.widows++;
    const k = orphanKind({ birthDate: r.birth_date, vitalStatus: r.vital_status, fatherStatus: r.father_status, motherStatus: r.mother_status }, today, maxAge);
    if (isOrphan(k)) {
      b.orphans++;
      const sp = side.spons.get(r.id) ?? [];
      if (!isSponsoredOn(sp, today)) b.unsponsored++;
      if (sp.some((s) => endsWithinDays(s, today, 30))) b.endingSoon++;
    }
  }
  // Branches with no households yet still appear (honest zeros).
  const allBranches = await all<{ id: string; name: string }>(env, branchId ? 'SELECT id, name FROM branches WHERE id = ?' : 'SELECT id, name FROM branches WHERE archived_at IS NULL', ...(branchId ? [branchId] : []));
  const branches = allBranches.map((br) => {
    const b = byBranch.get(br.id);
    return { id: br.id, name: br.name, households: b?.hh.size ?? 0, people: b?.people ?? 0, widows: b?.widows ?? 0, orphans: b?.orphans ?? 0, unsponsored: b?.unsponsored ?? 0, endingSoon: b?.endingSoon ?? 0 };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const totals = branches.reduce<CensusAgg>((t, b) => ({ households: t.households + b.households, people: t.people + b.people, widows: t.widows + b.widows, orphans: t.orphans + b.orphans, unsponsored: t.unsponsored + b.unsponsored, endingSoon: t.endingSoon + b.endingSoon }), { households: 0, people: 0, widows: 0, orphans: 0, unsponsored: 0, endingSoon: 0 });
  return { branches, totals };
}

export async function listOrphans(env: Env, today: string, maxAge: number, branchId?: string) {
  const minBirth = `${Number(today.slice(0, 4)) - maxAge}${today.slice(4)}`;
  const rows = await loadFacts(env, `WHERE p.vital_status = 'alive' AND p.birth_date > ? ${branchId ? 'AND h.branch_id = ?' : ''}`, minBirth, ...(branchId ? [branchId] : []));
  const candidates = rows.filter((r) => isOrphan(orphanKind({ birthDate: r.birth_date, vitalStatus: r.vital_status, fatherStatus: r.father_status, motherStatus: r.mother_status }, today, maxAge)));
  const side = await loadSideFacts(env, candidates.map((r) => r.id));
  const care = new Map<string, string | null>();
  for (let i = 0; i < candidates.length; i += 90) {
    const chunk = candidates.slice(i, i + 90).map((r) => r.id);
    const cs = await all<{ person_id: string; name: string | null }>(env,
      `SELECT oc.person_id, COALESCE(pp.full_name, oc.provider_name) AS name FROM orphan_care oc LEFT JOIN persons pp ON pp.id = oc.provider_person_id WHERE oc.person_id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
    for (const c of cs) care.set(c.person_id, c.name);
  }
  return candidates.map((r) => ({
    id: r.id, fullName: r.full_name, age: ageOn(r.birth_date!, today), branchName: r.branch_name ?? '—', householdId: r.household_id, branchId: r.branch_id,
    kind: orphanKind({ birthDate: r.birth_date, vitalStatus: r.vital_status, fatherStatus: r.father_status, motherStatus: r.mother_status }, today, maxAge)!,
    sponsored: isSponsoredOn(side.spons.get(r.id) ?? [], today),
    providerName: care.get(r.id) ?? null, birthDate: r.birth_date!,
  })).sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
}

export async function invalidateCensus(env: Env, branchId: string | null) {
  await Promise.all([env.CACHE.delete('census:all'), branchId ? env.CACHE.delete(`census:${branchId}`) : Promise.resolve()]);
}
