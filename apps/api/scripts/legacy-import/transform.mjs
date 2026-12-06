// D51: turns rows of the old system (Postgres, family-management) into rows of this app. Pure: no network, no secrets.
// `enc` encrypts a field (national IDs, account numbers, addresses) and is given by the caller, so tests use a fake.
// IDs are derived from the old row IDs (never from a national ID), so running the same import twice inserts nothing new.
// Mapping and owner decisions: docs/legacy-system-analysis.md §11 and DESIGN D49/D51.

export const BRANCHES = { abushalbia: 'أبو شلبية', alnaqra: 'النقرة', abunasr: 'أبو نصر', abumatar: 'أبو مطر', abuawda: 'أبو عودة' };
export const HOLDING = 'بلا فرع';

const t = (v) => (typeof v === 'string' ? v.replace(/[‎‏‪-‮]/g, '').trim() : v == null ? '' : String(v).trim());
const digits = (v) => t(v).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
const orNull = (v) => (t(v) ? t(v) : null);

/**
 * The family names, each written one way (owner, 2026-12-06): أبو طير, and the two branches that carry their own
 * name, أبو عودة and أبو نصر. The old records spell them many ways: ابو طير, ابوطير, أبوطير, ابو تير, تبوطير, الو طير,
 * ابونصر, ابوونصر, ابوعوده, a name glued to the word before it (سميرأبو طير, هالةابو طير), with tatweel or diacritics.
 * A bare بو counts only at a word start, so a name ending in alef before it is never cut, and the name must end there.
 */
const DI = '[\\u064B-\\u065F\\u0670\\u0640]*'; const SP = '[\\s\\-_.]*'; const END = '(?=$|[\\s\\-_.,،])';
const FAMILY_NAMES = [
  { to: 'أبو طير', core: `[طت]${DI}${SP}ي${DI}${SP}ر${DI}`, typos: 'تل' }, // تبوطير, الو طير
  { to: 'أبو نصر', core: `(?:و${DI}${SP})?ن${DI}${SP}ص${DI}${SP}ر${DI}`, typos: '' }, // ابوونصر
  { to: 'أبو عودة', core: `ع${DI}${SP}و${DI}${SP}د${DI}${SP}[ةه]${DI}`, typos: '' },
].map(({ to, core, typos }) => {
  const tail = `و${DI}${SP}${core}${END}`;
  const lead = typos.includes('ت') ? 'اأإآٱت' : 'اأإآٱ'; const b = typos.includes('ل') ? '[بل]' : 'ب';
  return { to, re: new RegExp([
    `(?<=^|\\s)[${lead}]${DI}${SP}${b}${DI}${SP}${tail}`, // at a word start
    `[أإآ]${DI}${SP}ب${DI}${SP}${tail}`,                    // glued to the word before it: سميرأبو طير
    `(?<=[\\u0621-\\u064A])ا${DI}ب${DI}${SP}${tail}`,       // glued, plain alef: هالةابو طير
    `(?<=^|\\s)ب${DI}${SP}${tail}`,                         // بو طير with no alef
  ].join('|'), 'g') };
});
export function canonicalFamilyName(name) {
  let n = t(name);
  if (!n) return n;
  for (const { to, re } of FAMILY_NAMES) n = n.replace(re, ` ${to} `);
  return n.replace(/\s+/g, ' ').trim();
}

/** Does a name carry one of the family names (أبو طير, أبو عودة, أبو نصر), however it was typed in the old system? */
export function hasFamilyName(name) {
  if (/(^|\s)أبو (طير|نصر|عودة)($|\s)/.test(canonicalFamilyName(name))) return true;
  const n = t(name).replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[\s\-_.]+/g, '');
  return /بو[طت]ير|الو[طت]ير/.test(n);
}

/** YYYY-MM-DD with a plausible year, else null. */
export function cleanDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(v));
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 2027 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Local Palestinian form 05XXXXXXXX where it can be recovered; other digits kept as written; null when empty. */
export function cleanPhone(v) {
  let d = digits(v);
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (/^(970|972)5\d{8}$/.test(d)) d = '0' + d.slice(3);
  if (/^5\d{8}$/.test(d)) d = '0' + d;
  return d.length >= 7 ? d : null;
}

const WALLET = /محفظ|wallet|جوال\s*باي|بال\s*باي|pal\s*pay|jawwal/i;
const INSTITUTIONS = [
  ['جوال باي', /جوال\s*باي|jawwal\s*pay/i, 'wallet'],
  ['بال باي', /بال\s*باي|pal\s*pay/i, 'wallet'],
  ['البنك الإسلامي الفلسطيني', /(الاسلامي|الإسلامي)\s*الفلسطيني/, 'bank'],
  ['البنك الإسلامي العربي', /(الاسلامي|الإسلامي)\s*العربي/, 'bank'],
  ['بنك القدس', /القدس/, 'bank'],
  ['البنك الوطني', /الوطني|tnb/i, 'bank'],
  ['بنك فلسطين', /فلسطين|bank of palestine|\bbop\b/i, 'bank'],
];
/** The old system kept bank account and e-wallet in one free-text field. The whole text is kept (encrypted) for review. */
export function parsePayment(v) {
  const raw = t(v);
  if (!raw) return { payMethod: null, payInstitution: null, account: null };
  const inst = INSTITUTIONS.find(([, re]) => re.test(raw));
  const payMethod = WALLET.test(raw) || inst?.[2] === 'wallet' ? 'wallet' : digits(raw) ? 'bank' : null;
  return { payMethod, payInstitution: inst?.[0] ?? null, account: raw };
}

const yesText = (flag, text) => (flag ? orNull(text) ?? 'نعم' : orNull(text));
function health(flags) {
  const h = { chronic_illness: yesText(flags.chronic, flags.chronicType), disability: yesText(flags.disability, flags.disabilityType), war_injury: yesText(flags.war, flags.warType), pregnant: flags.pregnant ? 1 : 0 };
  return h.chronic_illness || h.disability || h.war_injury || h.pregnant ? { ...h, needs_review: 1 } : null;
}

// Displacement (owner decision 2026-12-05: housing and displacement text is imported). Rafah and the middle area are
// tested before Khan Younis because "مواصي" alone is read as Khan Younis.
const GOVERNORATES = [
  ['rafah', /رفح/],
  ['middle', /دير\s*البلح|النصيرات|البريج|المغازي|الزوايد|الوسطى|المصدر|وادي\s*السلقا/],
  ['khanyounis', /خان\s*يونس|خانيونس|مواص|القرار|قرارة|بني\s*سهيلا|عبسان|خزاعة|موقع\s*التل|شارع\s*الحي|(مستشفى|مجمع)\s*ناصر|النمساوي|حي\s*ال[اأ]مل|العطار|المجايدة|[اأ]صداء|القادسية|ابراج\s*حمد|مدينة\s*حمد|التطبيقية|الحسيني|ال[اأ]قليمي/],
  ['north', /جباليا|بيت\s*لاهيا|بيت\s*حانون|الشمال|النزلة|الصفطاوي|التوام/],
  ['gaza', /غزة|غزه|الرمال|الشجاعي|الزيتون|تل\s*الهوى|الشيخ\s*رضوان|الصبرة|الدرج|التفاح|الشاطئ/],
];
export const governorateOf = (text) => GOVERNORATES.find(([, re]) => re.test(text))?.[0] ?? null;

/** household_status from the old flags and free text; null when no governorate can be read (the text then goes to the admin notes). */
export function livingStatus(f) {
  const loc = t(f.displaced_location); const housing = t(f.current_housing);
  const where = `${loc} ${housing}`;
  let governorate; let status;
  if (f.is_abroad) { governorate = 'abroad'; status = 'abroad'; }
  else if (f.is_displaced || loc) { governorate = governorateOf(where); status = /خيم/.test(where) ? 'tent' : /مدرس|ايواء|إيواء|مركز/.test(where) ? 'shelter' : 'displaced'; }
  else { governorate = governorateOf(housing) ?? governorateOf(t(f.original_residence)); status = 'home'; }
  const parts = [loc && `مكان النزوح: ${loc}`, housing && housing !== loc && `السكن الحالي: ${housing}`].filter(Boolean);
  const text = parts.length ? `من النظام القديم: ${parts.join(' · ')}`.slice(0, 300) : null;
  const short = loc || housing;
  return { governorate, status, area: short && short.length <= 40 ? short : null, text };
}

const SOCIAL = {
  married: 'active', 'متزوج/ة': 'active', polygamous: 'active', vulnerable_family: 'active', '': 'active',
  widowed: 'widowed', 'ارمل/ة': 'widowed', divorced: 'divorced', 'مطلقه': 'divorced', 'مطلق': 'divorced',
};
/** The old damage choices (family-data.tsx) to household_profile.war_damage. */
/** Arabic names of the old damage choices, for any note that mentions one. */
const DAMAGE_LABEL = { total_destruction_uninhabitable: 'هدم كلي غير قابل للسكن', partial_destruction_habitable: 'هدم جزئي قابل للسكن', minor_damage: 'أضرار بسيطة', custom: 'أخرى' };
export const DAMAGE = { total_destruction_uninhabitable: 'total', partial_destruction_habitable: 'partial', minor_damage: 'minor' };
/** The old member relations other than son and daughter (member-form.tsx), kept as a note on the person. */
const RELATION_LABEL = { mother: 'أم', father: 'أب', brother: 'أخ', sister: 'أخت', grandfather: 'جد', grandmother: 'جدة', uncle: 'عم', aunt: 'عمة', other: 'أخرى' };
/**
 * Words that stood in the old name fields in place of a name (owner report 2026-12-06: "ارمل", "ارمله شهيد", "مطلقه", "لا يوجد").
 * Returns the text as written (spaces collapsed) when every word of it is such a word, else null.
 */
const PLACEHOLDER_WORD = /^(?:[اأ]رمل[ةه]?|(?:ال)?زوج[ةه]?|شهيد[ةه]?|متوف(?:ي|ى|ية|يه|اة|اه)|مطلق[ةه]?|لا|يوجد|لايوجد)$/;
export function placeholderName(name) {
  const words = t(name).split(/[\s\-_.]+/).filter(Boolean);
  return words.length && words.every((w) => PLACEHOLDER_WORD.test(w)) ? words.join(' ') : null;
}
/** A feminine placeholder ("ارمله", "زوجه شهيد", "مطلقه") in the wife's field of a man's file: the file may be the woman's own. */
const feminine = (text) => /[اأ]رمل[ةه]|(^|\s)(ال)?زوج[ةه]|مطلق[ةه]/.test(text);
const SOCIAL_LABEL = { abandoned: 'متروكة', single: 'غير متزوج', polygamous: 'متعدد الزوجات', vulnerable_family: 'أسرة هشة' };

/**
 * @param {{ families: any[], members: any[], orphans: any[], users: any[] }} src rows as the old database returns them (snake_case)
 * @param {(plain: string) => Promise<string>} enc
 */
export async function transform(src, enc) {
  const encOrNull = async (v) => (t(v) ? enc(t(v)) : null);
  const out = { branches: [], household_status: [], persons: [], households: [], houses: [], household_members: [], marriages: [], person_health: [], household_profile: [], orphan_care: [], orphan_file: [], fills: [], noteFixes: [], noteAdds: [], removals: [], merges: [] };
  // Values that also fill an empty column of a row imported earlier, so the final run completes it (never overwrites).
  const fill = (table, key, id, col, value) => { if (value !== null && value !== undefined && value !== '') out.fills.push({ table, key, id, col, value }); };
  const stats = { familyNameRewritten: 0, skippedDuplicateMembers: 0, linkedSonsWhoHeadFamilies: 0, linkedDaughtersWhoAreWives: 0, duplicateMemberIds: 0, genderConflicts: 0, createdOrphanFathers: 0, orphanFatherConflicts: 0, duplicateOrphanIds: 0, femaleHeadSecondRecord: 0, placeholderWives: 0, mergedOrphanFathers: 0, droppedDates: 0, orphanImagesNotImported: 0 };

  const female = new Set(src.users.filter((u) => t(u.gender) === 'female').map((u) => u.id));
  const persons = new Map(); // id -> person row (mutable until the end)
  const byNationalId = new Map(); // digits -> person id (first seen wins)
  const healthBy = new Map();
  const famInfo = new Map(); // family id -> { headId, headGender, wifeId (in household, active), houseId, branch }
  const usedBranches = new Set();

  const date = (v) => { const d = cleanDate(v); if (!d && t(v)) stats.droppedDates++; return d; };
  const addPerson = async (p, nationalId) => {
    const nid = digits(nationalId);
    const name = canonicalFamilyName(p.full_name);
    if (name !== t(p.full_name)) stats.familyNameRewritten++;
    const row = { id: p.id, full_name: name || 'غير معروف', renamed: name !== t(p.full_name), notes: p.notes ?? null, gender: p.gender, birth_date: p.birth_date ?? null, father_id: null, mother_id: null, is_family_member: p.is_family_member ?? 1, vital_status: p.vital_status ?? 'alive', death_date: p.death_date ?? null, national_id_enc: nid ? await enc(nid) : null, occupation: orNull(p.occupation), branch_name: p.branch_name ?? null };
    persons.set(row.id, row);
    if (nid && !byNationalId.has(nid)) byNationalId.set(nid, row.id);
    return row;
  };
  const setHealth = (id, h) => { if (h) healthBy.set(id, { ...(healthBy.get(id) ?? {}), ...Object.fromEntries(Object.entries(h).filter(([, v]) => v)) }); };

  // 1. Families: head, wife, house, marriage, profile.
  for (const f of [...src.families].sort((a, b) => a.id - b.id)) {
    const branch = BRANCHES[t(f.branch)] ?? HOLDING;
    usedBranches.add(branch);
    const headGender = female.has(f.user_id) ? 'f' : 'm';
    const hh = `lg-hh-${f.id}`; const headId = `lg-h-${f.id}`;
    out.households.push({ id: hh, branch_name: branch, head_person_id: headId });
    await addPerson({ id: headId, full_name: f.husband_name, gender: headGender, birth_date: date(f.husband_birth_date), occupation: f.husband_job }, f.husband_id);
    out.household_members.push({ person_id: headId, household_id: hh, house_id: null, relation: 'head' });
    setHealth(headId, health({ chronic: f.has_chronic_illness, chronicType: f.chronic_illness_type, disability: f.has_disability, disabilityType: f.disability_type, war: f.has_war_injury, warType: f.war_injury_type, pregnant: headGender === 'f' && f.wife_pregnant }));
    if (headGender === 'f' && f.wife_pregnant) fill('person_health', 'person_id', headId, 'pregnant', 1);

    const social = t(f.social_status);
    const notes = [];
    if (orNull(f.admin_notes)) notes.push(t(f.admin_notes));
    if (social && !(social in SOCIAL)) notes.push(`الحالة الاجتماعية في النظام القديم: ${SOCIAL_LABEL[social] ?? social}`);
    if (social === 'polygamous') notes.push('متعدد الزوجات في النظام القديم: سُجلت زوجة واحدة، أضف الباقيات وحدد أم كل ابن');
    const damage = DAMAGE[t(f.war_damage_description)] ?? null;
    const code = t(f.war_damage_description);
    if (f.war_damage_2023 && !damage) notes.push(`متضرر من الحرب في النظام القديم${code ? `: ${DAMAGE_LABEL[code] ?? code}` : ''}. حدد درجة الضرر`);
    // An earlier import wrote the damage as an English code in a note (owner report 2026-12-06): now the damage has its own
    // field, so the final run takes that note out of rows imported before.
    if (code && damage) out.noteFixes.push({ household_id: hh, text: `متضرر من الحرب في النظام القديم: ${code}. حدد درجة الضرر` });
    fill('household_profile', 'household_id', hh, 'war_damage', damage);
    if (f.is_abroad) notes.push('مغترب في النظام القديم: حدد البلد');

    let wifeId = null; let houseId = null; let wifePerson = null;
    // A word in place of the wife's name: no person (she was showing as a person named ارمل in the memorial), a note instead.
    // An earlier import created that person: the final run removes it (sql.mjs, guarded) and adds the note.
    const placeholder = placeholderName(f.wife_name);
    if (placeholder) {
      stats.placeholderWives++;
      const note = headGender === 'm'
        ? `مكتوب في خانة الزوجة في النظام القديم: ${placeholder}، بدل اسمها. إن عُرف اسمها فأضفها من صفحة رب الأسرة${feminine(placeholder) ? '. وتحقق من جنس رب الأسرة: قد يكون الملف للمرأة نفسها' : ''}`
        : `مكتوب في خانة الزوج في النظام القديم: ${placeholder}، بدل اسمه. إن كان زوجها متوفى فأضفه من صفحتها`;
      notes.push(note); out.noteAdds.push({ household_id: hh, text: note });
      if (headGender === 'm') out.removals.push({ person_id: `lg-w-${f.id}` });
      else out.noteFixes.push({ household_id: hh, text: `سجل ثانٍ في النظام القديم باسم: ${canonicalFamilyName(f.wife_name)}. إن كان زوجها المتوفى فأضفه من صفحتها` });
    }
    const hasWife = !!t(f.wife_name) && !placeholder;
    if (hasWife && headGender === 'm') {
      const status = SOCIAL[social] ?? 'active';
      const id = `lg-w-${f.id}`; wifePerson = id;
      await addPerson({ id, full_name: f.wife_name, gender: 'f', birth_date: date(f.wife_birth_date), occupation: f.wife_job, is_family_member: hasFamilyName(f.wife_name) ? 1 : 0, vital_status: status === 'widowed' ? 'deceased' : 'alive', branch_name: status === 'active' ? null : branch }, f.wife_id);
      setHealth(id, health({ chronic: f.wife_has_chronic_illness, chronicType: f.wife_chronic_illness_type, disability: f.wife_has_disability, disabilityType: f.wife_disability_type, war: f.wife_has_war_injury, warType: f.wife_war_injury_type, pregnant: status === 'active' && f.wife_pregnant }));
      out.marriages.push({ id: `lg-mar-${f.id}`, husband_id: headId, wife_id: id, status });
      if (status === 'active') {
        houseId = `lg-ho-${f.id}`;
        out.houses.push({ id: houseId, household_id: hh, mother_person_id: id });
        out.household_members.push({ person_id: id, household_id: hh, house_id: houseId, relation: 'wife' });
        if (social !== 'polygamous') wifeId = id;
      }
    } else if (hasWife && headGender === 'f') {
      // A woman heads the family; the second record is either herself again or an unclear person: kept as a note for the rep.
      if (digits(f.wife_id) !== digits(f.husband_id)) { stats.femaleHeadSecondRecord++; notes.push(`سجل ثانٍ في النظام القديم باسم: ${canonicalFamilyName(f.wife_name)}. إن كان زوجها المتوفى فأضفه من صفحتها`); }
    }

    const living = livingStatus(f);
    if (living.governorate) out.household_status.push({ household_id: hh, governorate: living.governorate, area: living.area, status: living.status, needs: '[]', note: living.text });
    else if (living.text) notes.push(living.text);
    out.household_profile.push({ household_id: hh, war_damage: damage, phone_primary: cleanPhone(f.primary_phone), phone_secondary: cleanPhone(f.secondary_phone), origin_area: orNull(f.original_residence), landmark: orNull(f.landmark_near), admin_notes: notes.length ? notes.join('\n') : null, needs_review: 1 });
    famInfo.set(f.id, { hh, headId, headGender, wifeId, wifePerson, houseId, branch, headNid: digits(f.husband_id), wifeNid: placeholder ? '' : digits(f.wife_id) });
  }

  // Who is already a head or a wife, by national ID (a son who now heads a family, a daughter who is a wife elsewhere).
  const heads = new Map(); const wives = new Map();
  for (const fi of famInfo.values()) {
    if (fi.headNid && !heads.has(fi.headNid)) heads.set(fi.headNid, fi.headId);
    if (fi.wifeNid && fi.wifePerson && !wives.has(fi.wifeNid)) wives.set(fi.wifeNid, fi.wifePerson);
  }
  const linkToParents = (childId, fi) => {
    const c = persons.get(childId);
    if (childId === fi.headId || childId === fi.wifePerson) return; // never one's own parent
    if (fi.headGender === 'm') { c.father_id = fi.headId; if (fi.wifeId) c.mother_id = fi.wifeId; } else c.mother_id = fi.headId;
  };

  // 2. Members.
  const seenMember = new Set();
  for (const m of [...src.members].sort((a, b) => a.id - b.id)) {
    const fi = famInfo.get(m.family_id); if (!fi) continue;
    const nid = digits(m.member_id);
    if (nid && (nid === fi.headNid || nid === fi.wifeNid)) { stats.skippedDuplicateMembers++; continue; }
    const rel = t(m.relationship);
    const isChild = rel === 'son' || rel === 'daughter';
    if (isChild && nid && heads.has(nid) && heads.get(nid) !== fi.headId) { linkToParents(heads.get(nid), fi); stats.linkedSonsWhoHeadFamilies++; continue; }
    if (isChild && nid && wives.has(nid)) { linkToParents(wives.get(nid), fi); persons.get(wives.get(nid)).is_family_member = 1; stats.linkedDaughtersWhoAreWives++; continue; }
    if (nid && seenMember.has(nid)) { stats.duplicateMemberIds++; continue; }
    if (nid) seenMember.add(nid);
    const gender = t(m.gender) === 'female' ? 'f' : 'm';
    if ((rel === 'son' && gender === 'f') || (rel === 'daughter' && gender === 'm') || (rel === 'mother' && gender === 'm')) stats.genderConflicts++;
    const id = `lg-m-${m.id}`;
    const relNote = !isChild && rel ? `صلته بالأسرة في النظام القديم: ${RELATION_LABEL[rel] ?? rel}` : null;
    await addPerson({ id, full_name: m.full_name, gender, birth_date: date(m.birth_date), notes: relNote }, m.member_id);
    fill('persons', 'id', id, 'notes', relNote);
    if (isChild) linkToParents(id, fi);
    out.household_members.push({ person_id: id, household_id: fi.hh, house_id: isChild && fi.headGender === 'm' && fi.wifeId ? fi.houseId : null, relation: isChild ? 'child' : 'other' });
    setHealth(id, health({ chronic: m.has_chronic_illness, chronicType: m.chronic_illness_type, disability: m.is_disabled, disabilityType: m.disability_type, war: m.has_war_injury, warType: m.war_injury_type }));
  }

  // 3. Orphans: the orphan, the late father (created without a household when missing), the guardian, the orphan file.
  const fathers = new Map(); // father national ID -> { id, name, death }
  const fathersByName = new Map(); // family + name + death date -> father id: siblings whose father's ID was typed differently
  const seenOrphan = new Set();
  for (const o of [...src.orphans].sort((a, b) => a.id - b.id)) {
    const fi = famInfo.get(o.family_id); if (!fi) continue;
    const nid = digits(o.orphan_id);
    if (nid && seenOrphan.has(nid)) { stats.duplicateOrphanIds++; continue; }
    if (nid) seenOrphan.add(nid);
    if (o.has_image) stats.orphanImagesNotImported++;
    let orphanId = nid ? byNationalId.get(nid) : undefined;
    if (!orphanId) {
      orphanId = `lg-o-${o.id}`;
      await addPerson({ id: orphanId, full_name: o.orphan_name, gender: t(o.gender) === 'female' ? 'f' : 'm', birth_date: date(o.orphan_birth_date) }, o.orphan_id);
      out.household_members.push({ person_id: orphanId, household_id: fi.hh, house_id: null, relation: 'child' });
    }
    const child = persons.get(orphanId);
    // Father.
    const fnid = digits(o.father_id);
    const death = date(o.martyrdom_date);
    let fatherId = fnid ? byNationalId.get(fnid) : undefined;
    if (fatherId && fatherId === fi.headId) fatherId = undefined; // never the living guardian
    if (!fatherId) {
      const known = fnid && fathers.get(fnid);
      if (known) {
        fatherId = known.id;
        if (known.name !== t(o.father_name) || known.death !== death) stats.orphanFatherConflicts++;
      } else if (fathersByName.has(`${o.family_id}|${canonicalFamilyName(o.father_name)}|${death}`)) {
        // Same family, same father's name, same date: one father (the old file had a second ID for him on one sibling).
        // An earlier import made two: the final run moves the children to the first and removes the second (sql.mjs, guarded).
        fatherId = fathersByName.get(`${o.family_id}|${canonicalFamilyName(o.father_name)}|${death}`);
        out.merges.push({ from: `lg-of-${o.id}`, to: fatherId });
        const note = 'في سجل الأيتام القديم رقمان مختلفان لهوية هذا الأب: تحقق من رقم هويته';
        persons.get(fatherId).notes = note; fill('persons', 'id', fatherId, 'notes', note);
        stats.mergedOrphanFathers++;
      } else {
        fatherId = `lg-of-${o.id}`;
        await addPerson({ id: fatherId, full_name: o.father_name, gender: 'm', vital_status: t(o.martyrdom_type) === 'natural_death' ? 'deceased' : 'martyr', death_date: death, branch_name: fi.branch }, o.father_id);
        if (fnid) fathers.set(fnid, { id: fatherId, name: t(o.father_name), death });
        fathersByName.set(`${o.family_id}|${canonicalFamilyName(o.father_name)}|${death}`, fatherId);
        stats.createdOrphanFathers++;
      }
    }
    child.father_id = fatherId;
    // Mother: the family's wife when she is the guardian; a woman head when she is the guardian; otherwise unknown.
    const gnid = digits(o.guardian_id);
    child.mother_id = gnid && gnid === fi.wifeNid && fi.wifeId ? fi.wifeId : gnid && gnid === fi.headNid && fi.headGender === 'f' ? fi.headId : null;
    if (child.mother_id === null) out.household_members.find((r) => r.person_id === orphanId).house_id = null;
    // Guardian and file.
    const guardianId = gnid ? byNationalId.get(gnid) ?? null : null;
    // The guardian's birth date: on the guardian's own record when known and empty there, else a note on the care row.
    const gbd = date(o.guardian_birth_date); const guardian = guardianId ? persons.get(guardianId) : null;
    if (guardian && gbd && !guardian.birth_date) { guardian.birth_date = gbd; fill('persons', 'id', guardianId, 'birth_date', gbd); }
    const careNote = !guardianId && gbd ? `تاريخ ميلاد الوصي في النظام القديم: ${gbd}` : null;
    out.orphan_care.push({ person_id: orphanId, provider_person_id: guardianId, provider_name: guardianId ? null : orNull(o.guardian_name), provider_relation: null, notes: careNote });
    fill('orphan_care', 'person_id', orphanId, 'notes', careNote);
    const pay = parsePayment(o.bank_account_number);
    out.orphan_file.push({
      person_id: orphanId, pay_method: pay.payMethod, pay_institution: pay.payInstitution, account_enc: await encOrNull(pay.account), account_holder: orNull(o.account_holder_name),
      guardian_phone: cleanPhone(o.mobile_number), guardian_phone2: cleanPhone(o.backup_mobile_number), guardian_national_id_enc: guardianId ? null : await encOrNull(digits(o.guardian_id)),
      address_current_enc: await encOrNull(o.current_address), address_origin_enc: await encOrNull(o.original_address), needs_review: 1,
    });
    setHealth(orphanId, health({ chronic: o.has_chronic_illness, chronicType: o.chronic_illness_type, disability: o.is_disabled, disabilityType: o.disability_type, war: o.has_war_injury, warType: o.war_injury_type }));
  }

  for (const b of usedBranches) out.branches.push({ name: b, is_holding: b === HOLDING ? 1 : 0 });
  for (const p of persons.values()) out.persons.push(p);
  for (const [person_id, h] of healthBy) out.person_health.push({ person_id, chronic_illness: h.chronic_illness ?? null, disability: h.disability ?? null, war_injury: h.war_injury ?? null, pregnant: h.pregnant ? 1 : 0, needs_review: 1 });
  return { rows: out, stats };
}
