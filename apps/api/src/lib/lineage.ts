// D48: parent links. One place checks every link, whoever makes it (rep, committee, or an approved head's request).
import type { ParentCandidate, VitalStatus } from '@abutair/shared';
import type { Env } from '../env';
import { ApiError, notFound } from './http';
import { all, first } from './db';
import { nameKey, nameKeySql } from './names';

export type ParentRole = 'father' | 'mother';
export const PARENT_COL: Record<ParentRole, 'father_id' | 'mother_id'> = { father: 'father_id', mother: 'mother_id' };

/** A household member takes the household's branch; anyone else (an ancestor added from a descendant) the branch stored on the person. */
export async function branchOfPerson(env: Env, personId: string) {
  const r = await first<{ branch_id: string | null }>(env,
    'SELECT COALESCE(h.branch_id, p.branch_id) AS branch_id FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id WHERE p.id = ?', personId);
  return r?.branch_id ?? null;
}

/** Walk both lines upward from `fromId` and say whether `targetId` is among the ancestors (or is `fromId`). The depth cap ends the walk even if bad data already holds a loop. */
export async function isAncestorOrSelf(env: Env, fromId: string, targetId: string) {
  const r = await first(env, `WITH RECURSIVE up(id, depth) AS (
      SELECT ?, 0
      UNION
      SELECT CASE k.n WHEN 1 THEN p.father_id ELSE p.mother_id END, up.depth + 1
      FROM up JOIN persons p ON p.id = up.id JOIN (SELECT 1 AS n UNION ALL SELECT 2) k
      WHERE up.depth < 40 AND (CASE k.n WHEN 1 THEN p.father_id ELSE p.mother_id END) IS NOT NULL
    ) SELECT 1 FROM up WHERE id = ? LIMIT 1`, fromId, targetId);
  return !!r;
}

const yearsBefore = (iso: string, years: number) => `${String(Number(iso.slice(0, 4)) - years).padStart(4, '0')}${iso.slice(4)}`;

/**
 * Throws an ApiError when `parentId` cannot be the child's father or mother. A null parentId (unlink) always passes.
 * childId null = a person being created now (no cycle possible); pass their birth date for the age check.
 */
export async function checkParentLink(env: Env, childId: string | null, role: ParentRole, parentId: string | null, newChildBirth: string | null = null) {
  if (!parentId) return;
  if (parentId === childId) throw new ApiError(400, 'self_parent', 'لا يمكن أن يكون الشخص والد نفسه');
  const child = childId ? await first<{ birth_date: string | null }>(env, 'SELECT birth_date FROM persons WHERE id = ?', childId) : { birth_date: newChildBirth };
  if (!child) throw notFound('الشخص غير موجود');
  const parent = await first<{ gender: string; birth_date: string | null; death_date: string | null }>(env, 'SELECT gender, birth_date, death_date FROM persons WHERE id = ?', parentId);
  if (!parent) throw notFound(role === 'father' ? 'الأب غير موجود في السجل' : 'الأم غير موجودة في السجل');
  if (role === 'father' && parent.gender !== 'm') throw new ApiError(400, 'parent_gender', 'الأب يجب أن يكون ذكرًا');
  if (role === 'mother' && parent.gender !== 'f') throw new ApiError(400, 'parent_gender', 'الأم يجب أن تكون أنثى');
  if (childId && (await isAncestorOrSelf(env, parentId, childId))) throw new ApiError(409, 'lineage_cycle', 'هذا الربط يجعل الشخص جدًّا لنفسه. تحقق من الاختيار');
  if (child.birth_date && parent.birth_date && parent.birth_date > yearsBefore(child.birth_date, 12)) {
    throw new ApiError(400, 'parent_age', 'تاريخ ميلاد الوالد لا يسبق تاريخ ميلاد الابن بـ 12 سنة على الأقل. تحقق من التواريخ');
  }
  // A father may die before his child is born (months, not years).
  if (child.birth_date && parent.death_date && parent.death_date < yearsBefore(child.birth_date, 1)) {
    throw new ApiError(400, 'parent_died', 'تاريخ وفاة الوالد قبل ميلاد الابن بأكثر من سنة. تحقق من التواريخ');
  }
}

/**
 * Registry search for the parent picker. Household-less ancestors are included so nobody adds the same grandfather twice.
 * Admins see birth year and vital status; a head sees names and branch only.
 */
export async function searchParents(env: Env, q: string, gender: 'm' | 'f', full: boolean): Promise<ParentCandidate[]> {
  if (q.length < 2) return [];
  const rows = await all<{ id: string; full_name: string; father_name: string | null; grandfather_name: string | null; great_name: string | null; branch_name: string | null; birth_date: string | null; vital_status: VitalStatus; is_family_member: number }>(env,
    `SELECT p.id, p.full_name, f.full_name AS father_name, g.full_name AS grandfather_name, gg.full_name AS great_name, b.name AS branch_name, p.birth_date, p.vital_status, p.is_family_member
     FROM persons p LEFT JOIN persons f ON f.id = p.father_id LEFT JOIN persons g ON g.id = f.father_id LEFT JOIN persons gg ON gg.id = g.father_id
     LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id
     LEFT JOIN branches b ON b.id = COALESCE(h.branch_id, p.branch_id)
     WHERE p.gender = ? AND ${nameKeySql('p.full_name')} LIKE ? ORDER BY p.full_name LIMIT 30`, gender, `%${nameKey(q)}%`);
  return rows.map((r) => ({
    id: r.id, fullName: r.full_name, fatherName: r.father_name, grandfatherName: r.grandfather_name, greatGrandfatherName: r.great_name, branchName: r.branch_name,
    ...(full ? { birthYear: r.birth_date ? Number(r.birth_date.slice(0, 4)) : null, vitalStatus: r.vital_status, isFamilyMember: !!r.is_family_member } : {}),
  }));
}
