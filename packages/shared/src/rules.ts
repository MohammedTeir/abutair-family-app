export type VitalStatus = 'alive' | 'deceased' | 'martyr';
export type OrphanKind = 'father' | 'mother' | 'both';

/** Whole years between ISO date `birth` and `today` (YYYY-MM-DD). */
export function ageOn(birth: string, today: string): number {
  const [by, bm, bd] = birth.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return age;
}

/**
 * D5: orphan = father not alive and age < maxAge. Lost mother only is flagged separately ('mother').
 * Returns null when the person is not an orphan by any definition, or is too old / birth date unknown.
 */
export function orphanKind(p: { birthDate: string | null; vitalStatus: VitalStatus; fatherStatus: VitalStatus | null; motherStatus: VitalStatus | null }, today: string, maxAge = 18): OrphanKind | null {
  if (p.vitalStatus !== 'alive' || !p.birthDate) return null;
  if (ageOn(p.birthDate, today) >= maxAge) return null;
  const f = p.fatherStatus !== null && p.fatherStatus !== 'alive';
  const m = p.motherStatus !== null && p.motherStatus !== 'alive';
  if (f && m) return 'both';
  if (f) return 'father';
  if (m) return 'mother';
  return null;
}
/** Counts as "يتيم" in the census (father lost) — 'mother'-only is tracked but not counted as orphan. */
export const isOrphan = (k: OrphanKind | null) => k === 'father' || k === 'both';

export type MarriageLite = { status: 'active' | 'divorced' | 'widowed'; husbandStatus: VitalStatus; startDate: string | null };
/** Widow: has a marriage ended by the husband's death and no later active marriage. */
export function isWidow(gender: 'm' | 'f', vital: VitalStatus, marriages: MarriageLite[]): boolean {
  if (gender !== 'f' || vital !== 'alive') return false;
  const widowed = marriages.filter((m) => m.status === 'widowed' || (m.status === 'active' && m.husbandStatus !== 'alive'));
  if (!widowed.length) return false;
  const active = marriages.some((m) => m.status === 'active' && m.husbandStatus === 'alive');
  return !active;
}

export type SponsorshipLite = { status: 'active' | 'ended'; startDate: string; endDate: string | null };
export function isSponsoredOn(s: SponsorshipLite[], today: string): boolean {
  return s.some((x) => x.status === 'active' && x.startDate <= today && (!x.endDate || x.endDate >= today));
}
export function endsWithinDays(s: SponsorshipLite, today: string, days: number): boolean {
  if (s.status !== 'active' || !s.endDate) return false;
  const diff = (Date.parse(s.endDate) - Date.parse(today)) / 86_400_000;
  return diff >= 0 && diff <= days;
}

/** Normalise a Palestinian / international phone to E.164. Accepts 059xxxxxxx, 056xxxxxxx, +970…, +972…, 00970… */
export function normalizePhone(input: string): string | null {
  let s = input.replace(/[\s\-()]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^05\d{8}$/.test(s)) s = '+970' + s.slice(1);
  if (!/^\+\d{8,15}$/.test(s)) return null;
  return s;
}
