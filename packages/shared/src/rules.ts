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

/** D33: child age bands for aid planning (milk and nappies, school supplies). Null outside 0–15 or when the birth date is unknown. */
export const AGE_BANDS = ['0-1', '2-5', '6-10', '11-15'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const AGE_BAND_LABELS: Record<AgeBand, string> = { '0-1': 'أقل من سنتين', '2-5': 'من 2 إلى 5', '6-10': 'من 6 إلى 10', '11-15': 'من 11 إلى 15' };
export function ageBand(birth: string | null, today: string): AgeBand | null {
  if (!birth) return null;
  const a = ageOn(birth, today);
  if (a < 0) return null;
  if (a < 2) return '0-1';
  if (a <= 5) return '2-5';
  if (a <= 10) return '6-10';
  if (a <= 15) return '11-15';
  return null;
}

/**
 * D31: suggested household priority, 1 = most urgent, 5 = ordinary. A written rule, so reps can explain it;
 * the rep confirms or changes it, and the app never acts on the suggestion alone.
 */
export type PriorityFacts = { orphans: number; widows: number; living: string | null; healthCases: number; pregnant: number; nursing?: number; under5: number; members: number; warDamage: string | null };
export const PRIORITY_RULES = [
  'أيتام في الأسرة: 3 نقاط',
  'أرملة في الأسرة: 2',
  'السكن في خيمة أو مركز إيواء: 2، والنزوح عند أقارب: 1',
  'هدم كلي للبيت: 2، وهدم جزئي: 1',
  'كل فرد بمرض مزمن أو إعاقة أو إصابة حرب: 1، وبحد أقصى 2',
  'حامل في الأسرة: 1',
  'مرضعة في الأسرة: 1',
  'طفلان أو أكثر دون 6 سنوات: 1',
  'ثمانية أفراد أو أكثر: 1',
  'المجموع 7 فأكثر = أولوية 1، و5–6 = 2، و3–4 = 3، و1–2 = 4، وصفر = 5',
] as const;
export function suggestPriority(f: PriorityFacts): { priority: 1 | 2 | 3 | 4 | 5; score: number; reasons: string[] } {
  const reasons: string[] = []; let score = 0;
  const add = (n: number, why: string) => { score += n; reasons.push(why); };
  if (f.orphans > 0) add(3, f.orphans === 1 ? 'يتيم في الأسرة' : `${f.orphans} أيتام في الأسرة`);
  if (f.widows > 0) add(2, 'أرملة في الأسرة');
  if (f.living === 'tent' || f.living === 'shelter') add(2, f.living === 'tent' ? 'تسكن في خيمة' : 'تسكن في مركز إيواء');
  else if (f.living === 'displaced') add(1, 'نازحة عند أقارب');
  if (f.warDamage === 'total') add(2, 'البيت مهدوم كليًا');
  else if (f.warDamage === 'partial') add(1, 'البيت مهدوم جزئيًا');
  if (f.healthCases > 0) add(Math.min(2, f.healthCases), f.healthCases === 1 ? 'فرد بحالة صحية' : `${f.healthCases} أفراد بحالات صحية`);
  if (f.pregnant > 0) add(1, 'حامل في الأسرة');
  if ((f.nursing ?? 0) > 0) add(1, 'مرضعة في الأسرة');
  if (f.under5 >= 2) add(1, `${f.under5} أطفال دون 6 سنوات`);
  if (f.members >= 8) add(1, `${f.members} أفراد`);
  const priority = score >= 7 ? 1 : score >= 5 ? 2 : score >= 3 ? 3 : score >= 1 ? 4 : 5;
  return { priority, score, reasons };
}

/**
 * Registry questions at join time (DESIGN D41). A helper for the rep, never a login:
 * the requester is never told whether an answer was right, and only the score is stored.
 */
export const KBA_KEYS = ['birthYear', 'motherName', 'spouseName', 'childrenCount'] as const;
export type KbaKey = (typeof KBA_KEYS)[number];
export const KBA_LABELS: Record<KbaKey, string> = {
  birthYear: 'سنة ميلادك (مثل 1985)',
  motherName: 'الاسم الأول لوالدتك',
  spouseName: 'الاسم الأول لزوجك أو زوجتك',
  childrenCount: 'عدد أبنائك وبناتك الأحياء',
};
export const KBA_MAX_QUESTIONS = 3;
/** D58: a weak score (less than half right, e.g. 0 or 1 of 3) is flagged in red for the rep. The requester is never told. */
export const kbaWeak = (score: number | null | undefined, total: number | null | undefined) => !!total && (score ?? 0) < Math.ceil(total / 2);
const toAsciiDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
/** First name, normalized: no diacritics or tatweel, one alef, ة→ه, ى→ي, no leading «ال». «عبد الله» and «أبو بكر» stay one name. */
export function normalizeFirstName(input: string): string {
  const s = input.replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .trim().replace(/\s+/g, ' ');
  const words = s.split(' ').filter(Boolean);
  if (!words.length) return '';
  let first = words[0]!;
  if ((first === 'عبد' || first === 'ابو') && words[1]) first += words[1];
  if (first.startsWith('ال') && first.length > 3) first = first.slice(2);
  return first.toLowerCase();
}
/** True when the answer matches one of the expected values (a man can have more than one wife). */
export function kbaMatch(key: KbaKey, expected: string[], answer: string | undefined): boolean {
  if (!answer?.trim() || !expected.length) return false;
  if (key === 'birthYear' || key === 'childrenCount') {
    const n = toAsciiDigits(answer).replace(/\D/g, '');
    return n !== '' && expected.some((e) => Number(e) === Number(n));
  }
  const a = normalizeFirstName(answer);
  return a !== '' && expected.some((e) => normalizeFirstName(e) === a);
}

/** Login questions (DESIGN D43): one of these, drawn at random from the facts on record. */
export const LOGIN_QUESTION_KEYS = ['nationalIdLast4', 'birthDate', 'motherName', 'spouseName'] as const;
export type LoginQuestionKey = (typeof LOGIN_QUESTION_KEYS)[number];
export const LOGIN_QUESTION_LABELS: Record<LoginQuestionKey, string> = {
  nationalIdLast4: 'آخر 4 أرقام من رقم هويتك',
  birthDate: 'تاريخ ميلادك',
  motherName: 'الاسم الأول لوالدتك',
  spouseName: 'الاسم الأول لزوجك أو زوجتك',
};
/** Reads "21/3/1985", "21-03-1985", "1985-03-21" or Arabic digits into YYYY-MM-DD; null if not a real date. */
export function parseLooseDate(input: string): string | null {
  const nums = toAsciiDigits(input).match(/\d+/g);
  if (!nums || nums.length !== 3) return null;
  let [a, b, c] = nums.map(Number) as [number, number, number];
  let y: number, m: number, d: number;
  if (nums[0]!.length === 4) { y = a; m = b; d = c; } else { d = a; m = b; y = c; }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const t = new Date(iso + 'T00:00:00Z');
  return Number.isNaN(t.getTime()) || t.getUTCDate() !== d ? null : iso;
}
/** Last 4 digits of an ID, in Arabic or Latin digits. */
export const last4Digits = (s: string) => toAsciiDigits(s).replace(/\D/g, '').slice(-4);

// ---------- D72: pregnancy month and breastfeeding ----------
/** A pregnancy still counts this many days after its due date, then it stops counting by itself (the rep records the baby). */
export const PREGNANCY_GRACE_DAYS = 30;
/** Breastfeeding counts for this many months after the baby's birth, then stops by itself. */
export const NURSING_MONTHS = 24;
const DAY_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export function addDaysIso(iso: string, n: number): string { return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10); }
export function addMonthsIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
/** The expected birth date from the month the mother is in now (1 to 9). */
export function dueDateFromMonth(month: number, today: string): string { return addMonthsIso(today, 9 - Math.min(9, Math.max(1, Math.round(month)))); }
/** The month of pregnancy (1 to 9) on `today`, from the expected birth date. */
export function pregnancyMonth(dueDate: string, today: string): number {
  const monthsLeft = Math.round((utc(dueDate) - utc(today)) / DAY_MS / 30.44);
  return Math.min(9, Math.max(1, 9 - monthsLeft));
}
/** Counts as pregnant: recorded, and not more than the grace period past the due date (no due date: until the rep changes it). */
export const pregnancyActive = (pregnant: boolean, dueDate: string | null, today: string) => pregnant && (!dueDate || today <= addDaysIso(dueDate, PREGNANCY_GRACE_DAYS));
/** Past the due date: the app reminds the rep to record the baby. */
export const pregnancyOverdue = (pregnant: boolean, dueDate: string | null, today: string) => pregnant && !!dueDate && today > dueDate;
/** Counts as breastfeeding: the baby was born on or before today and less than NURSING_MONTHS ago. */
export const nursingActive = (since: string | null, today: string) => !!since && since <= today && today < addMonthsIso(since, NURSING_MONTHS);
