// D51: the legacy import, end to end on the test database (fake rows only): transform, SQL, run twice, check the registry.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { transform, parsePayment, cleanPhone, cleanDate, hasFamilyName, canonicalFamilyName, placeholderName } from '../scripts/legacy-import/transform.mjs';
// @ts-expect-error plain JS module
import { toSql, expectedCounts, countSql } from '../scripts/legacy-import/sql.mjs';
// @ts-expect-error plain JS module
import { makeEnc } from '../scripts/legacy-import/enc.mjs';
import { decryptField } from '../src/lib/crypto';

const fam = (id: number, o: Record<string, unknown> = {}) => ({
  id, user_id: id, husband_name: `رب ${id}`, husband_id: `9000000${id}0`.slice(0, 9), husband_birth_date: '1970-01-01', husband_job: null,
  wife_name: `زوجة ${id}`, wife_id: `8000000${id}0`.slice(0, 9), wife_birth_date: '1975-02-02', social_status: 'married', branch: 'abushalbia',
  primary_phone: '599000001', secondary_phone: '', original_residence: 'بيت لاهيا', landmark_near: null, admin_notes: null, ...o,
});
const SRC = {
  users: [{ id: 1, gender: 'male' }, { id: 2, gender: 'male' }, { id: 3, gender: 'female' }, { id: 4, gender: 'male' }],
  families: [
    fam(1, { has_chronic_illness: true, chronic_illness_type: 'سكري', admin_notes: 'سطر أول\nسطر ثانٍ', is_displaced: true, displaced_location: 'مواصي خانيونس', current_housing: 'خيمة' }),
    fam(2, { branch: null }),                                   // holding branch; its head is a son in family 1
    fam(3, { wife_id: '900000030', social_status: 'widowed', is_displaced: true, displaced_location: 'مكان لا يُعرف' }), // a woman head, second record is herself
    fam(4, { social_status: 'polygamous' }),                    // its wife is a daughter of family 1
  ],
  members: [
    { id: 10, family_id: 1, full_name: 'رب 1', member_id: '900000010', gender: 'male', relationship: 'father' },   // duplicate of the head
    { id: 11, family_id: 1, full_name: 'زوجة 1', member_id: '800000010', gender: 'female', relationship: 'mother' }, // duplicate of the wife
    { id: 12, family_id: 1, full_name: 'ابن', member_id: '700000012', birth_date: '2010-05-05', gender: 'male', relationship: 'son' },
    { id: 13, family_id: 1, full_name: 'رب 2', member_id: '900000020', gender: 'male', relationship: 'son' },        // heads family 2
    { id: 14, family_id: 1, full_name: 'زوجة 4', member_id: '800000040', gender: 'female', relationship: 'daughter' }, // wife in family 4
    { id: 15, family_id: 1, full_name: 'ابن مكرر', member_id: '700000012', gender: 'male', relationship: 'son' },   // duplicate ID
    { id: 16, family_id: 1, full_name: 'يتيم', member_id: '700000016', birth_date: '2016-01-01', gender: 'male', relationship: 'son', has_chronic_illness: true },
  ],
  orphans: [
    { id: 20, family_id: 1, orphan_name: 'يتيم', orphan_id: '700000016', orphan_birth_date: '2016-01-01', gender: 'male', guardian_name: 'زوجة 1', guardian_id: '800000010',
      father_name: 'أب شهيد', father_id: '600000020', martyrdom_date: '2024-03-01', martyrdom_type: 'war_2023', bank_account_number: 'محفظة جوال باي 0599123456',
      account_holder_name: 'زوجة 1', current_address: 'عنوان حالي', original_address: 'عنوان أصلي', mobile_number: '0599000002', backup_mobile_number: '+970 59 900 0003', has_image: true },
    { id: 21, family_id: 1, orphan_name: 'يتيمة', orphan_id: '700000021', orphan_birth_date: '2018-01-01', gender: 'female', guardian_name: 'وصي من خارج السجل', guardian_id: '500000021',
      father_name: 'أب شهيد', father_id: '600000020', martyrdom_date: '2024-03-01', martyrdom_type: 'war_2023', bank_account_number: 'بنك فلسطين 1234567',
      account_holder_name: 'وصي', current_address: 'عنوان', original_address: '', mobile_number: '599000004', backup_mobile_number: '' },
  ],
};

async function runSql(sql: string) {
  const lines = sql.split('\n').filter((l) => l && !l.startsWith('--'));
  await env.DB.batch(lines.map((l) => env.DB.prepare(l)));
}
const one = <T = any>(q: string, ...p: unknown[]) => env.DB.prepare(q).bind(...p).first<T>();

describe('legacy import (D51)', () => {
  it('cleans phones, dates and payment text', () => {
    expect(cleanPhone('599123456')).toBe('0599123456');
    expect(cleanPhone('‏‪059-912-3456‬‏')).toBe('0599123456');
    expect(cleanPhone('+970599123456')).toBe('0599123456');
    expect(cleanPhone('')).toBeNull();
    expect(cleanDate('2020-13-01')).toBeNull();
    expect(cleanDate('')).toBeNull();
    expect(parsePayment('محفظة 0599123456')).toMatchObject({ payMethod: 'wallet' });
    expect(parsePayment('بنك القدس 1234567')).toMatchObject({ payMethod: 'bank', payInstitution: 'بنك القدس' });
    expect(parsePayment('1234567')).toMatchObject({ payMethod: 'bank', payInstitution: null });
  });

  it('recognises the family name however it was typed', () => {
    for (const n of ['أبو طير', 'ابوطير', 'أبوطير', 'ابو تير', 'أبو تير', 'تبوتير', 'إبو طير', 'أبـو طـير', 'أَبُو طَير', 'الو طير']) expect(hasFamilyName(`سارة محمد ${n}`)).toBe(true);
    for (const n of ['سارة ابونصر', 'سارة أبو عوده']) expect(hasFamilyName(n)).toBe(true); // the two branches with their own name
    for (const n of ['سارة أبو شلبية', 'سارة الطيراوي', 'سارة أبو طه', 'سارة نصر محمد', 'سارة أبو عمرة', '']) expect(hasFamilyName(n)).toBe(false);
  });

  it('writes the family name one way', () => {
    const cases: Record<string, string> = {
      'سارة ابوطير': 'سارة أبو طير', 'هدى ابو تير': 'هدى أبو طير', 'رنا تبوطير': 'رنا أبو طير', 'ليلى الو طير': 'ليلى أبو طير',
      'سميرأبو طير': 'سمير أبو طير', 'هالةابو طير': 'هالة أبو طير', 'سعاد أبـو طـيـر': 'سعاد أبو طير', 'مريم أَبُو طَير': 'مريم أبو طير',
      'مصطفا بوطير': 'مصطفا أبو طير', 'محمد ابو طير الصغير': 'محمد أبو طير الصغير',
      'احمد ابونصر': 'احمد أبو نصر', 'رنا ابوونصر': 'رنا أبو نصر', 'سعاد ابوعوده': 'سعاد أبو عودة', 'هدى ابوعوٍدة': 'هدى أبو عودة',
      'محمد أبو نصرالله': 'محمد أبو نصرالله', 'محمد نصر أبو طير': 'محمد نصر أبو طير',
      'فاطمة أبو شلبية': 'فاطمة أبو شلبية', 'نور الطيراوي': 'نور الطيراوي', 'محمد أبو طير': 'محمد أبو طير',
    };
    for (const [from, to] of Object.entries(cases)) expect(canonicalFamilyName(from)).toBe(to);
  });

  it('rewrites the spelling of names imported earlier, unless they were edited in the app', async () => {
    const enc = await makeEnc(env.ID_ENC_KEY);
    const src = { ...SRC, families: SRC.families.map((f) => (f.id <= 2 ? { ...f, husband_name: 'رب ابوطير' } : f)) };
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'nm1' } }));
    // As an older import left them: the old spelling. Head 2 was then edited in the app.
    await env.DB.prepare(`UPDATE persons SET full_name = 'رب ابوطير' WHERE id IN ('lg-h-1', 'lg-h-2')`).run();
    await env.DB.prepare(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id) VALUES ('a-name-2', NULL, 'person.update', 'person', 'lg-h-2')`).run();
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'nm2' } }));
    expect(await one(`SELECT full_name FROM persons WHERE id = 'lg-h-1'`)).toEqual({ full_name: 'رب أبو طير' });
    expect(await one(`SELECT full_name FROM persons WHERE id = 'lg-h-2'`)).toEqual({ full_name: 'رب ابوطير' });
  });

  it('marks a wife with the family name as from the family, and corrects an earlier import unless she was edited in the app', async () => {
    const enc = await makeEnc(env.ID_ENC_KEY);
    await runSql(toSql(await transform(SRC, enc), { auditMeta: { runId: 'fam1' } }));
    expect(await one(`SELECT is_family_member FROM persons WHERE id = 'lg-w-2'`)).toEqual({ is_family_member: 0 });
    // Someone already set wife 1 by hand in the app: her choice stays.
    await env.DB.prepare(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id) VALUES ('a-fam-1', NULL, 'person.update', 'person', 'lg-w-1')`).run();
    const renamed = { ...SRC, families: SRC.families.map((f) => (f.id === 2 ? { ...f, wife_name: 'سارة ابو تير' } : f.id === 1 ? { ...f, wife_name: 'منى أبوطير' } : f)) };
    await runSql(toSql(await transform(renamed, enc), { auditMeta: { runId: 'fam2' } }));
    expect(await one(`SELECT is_family_member FROM persons WHERE id = 'lg-w-2'`)).toEqual({ is_family_member: 1 });
    expect(await one(`SELECT is_family_member FROM persons WHERE id = 'lg-w-1'`)).toEqual({ is_family_member: 0 });
  });

  it('imports the registry, links generations, encrypts, and a second run adds nothing', async () => {
    const result = await transform(SRC, await makeEnc(env.ID_ENC_KEY));
    const sql = toSql(result, { auditMeta: { runId: 'test1' } });
    await runSql(sql);
    await runSql(toSql(await transform(SRC, await makeEnc(env.ID_ENC_KEY)), { auditMeta: { runId: 'test1' } }));
    const counts = await one(countSql());
    const { _slack, ...want } = expectedCounts(result);
    expect(counts).toEqual(want);

    // Branches by name; families with no branch go to the holding branch.
    expect(await one(`SELECT is_holding FROM branches WHERE name = 'بلا فرع'`)).toEqual({ is_holding: 1 });
    expect(await one(`SELECT b.name FROM households h JOIN branches b ON b.id = h.branch_id WHERE h.id = 'lg-hh-1'`)).toEqual({ name: 'أبو شلبية' });
    // Duplicate father/mother rows and the duplicate ID are not imported.
    expect(result.stats).toMatchObject({ skippedDuplicateMembers: 2, duplicateMemberIds: 1, linkedSonsWhoHeadFamilies: 1, linkedDaughtersWhoAreWives: 1, createdOrphanFathers: 1, orphanImagesNotImported: 1 });
    expect(await one(`SELECT COUNT(*) AS n FROM household_members WHERE household_id = 'lg-hh-1'`)).toEqual({ n: 5 }); // head, wife, son, the orphan who was a member, the new orphan
    // A child: father = head, mother = the only wife.
    expect(await one(`SELECT father_id, mother_id FROM persons WHERE id = 'lg-m-12'`)).toEqual({ father_id: 'lg-h-1', mother_id: 'lg-w-1' });
    // The son who heads family 2 and the daughter who is a wife in family 4 are linked, not duplicated.
    expect(await one(`SELECT father_id FROM persons WHERE id = 'lg-h-2'`)).toEqual({ father_id: 'lg-h-1' });
    expect(await one(`SELECT father_id, is_family_member FROM persons WHERE id = 'lg-w-4'`)).toEqual({ father_id: 'lg-h-1', is_family_member: 1 });
    expect(await one(`SELECT COUNT(*) AS n FROM persons WHERE id IN ('lg-m-13', 'lg-m-14', 'lg-m-15', 'lg-m-10', 'lg-m-11')`)).toEqual({ n: 0 });
    // A woman head: no wife, no marriage.
    expect(await one(`SELECT gender FROM persons WHERE id = 'lg-h-3'`)).toEqual({ gender: 'f' });
    expect(await one(`SELECT COUNT(*) AS n FROM marriages WHERE husband_id = 'lg-h-3' OR wife_id = 'lg-h-3'`)).toEqual({ n: 0 });
    // Polygamous: the children's mother is left for the rep.
    expect((await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-4'`))!.admin_notes).toContain('متعدد الزوجات');
    // Notes keep their line breaks.
    expect((await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-1'`))!.admin_notes).toBe('سطر أول\nسطر ثانٍ');
    expect(await one(`SELECT phone_primary, needs_review FROM household_profile WHERE household_id = 'lg-hh-1'`)).toEqual({ phone_primary: '0599000001', needs_review: 1 });

    // Orphans: the matched member keeps one record; the late father is created once for both siblings, without a household.
    const orphan = await one(`SELECT father_id, mother_id FROM persons WHERE id = 'lg-m-16'`);
    expect(orphan).toEqual({ father_id: 'lg-of-20', mother_id: 'lg-w-1' });
    expect(await one(`SELECT father_id, mother_id FROM persons WHERE id = 'lg-o-21'`)).toEqual({ father_id: 'lg-of-20', mother_id: null });
    expect(await one(`SELECT p.vital_status, p.death_date, b.name AS branch, (SELECT COUNT(*) FROM household_members WHERE person_id = p.id) AS hm FROM persons p JOIN branches b ON b.id = p.branch_id WHERE p.id = 'lg-of-20'`))
      .toEqual({ vital_status: 'martyr', death_date: '2024-03-01', branch: 'أبو شلبية', hm: 0 });
    // Guardian in the registry is linked; one outside it keeps name and encrypted ID.
    expect(await one(`SELECT provider_person_id, provider_name FROM orphan_care WHERE person_id = 'lg-m-16'`)).toEqual({ provider_person_id: 'lg-w-1', provider_name: null });
    expect(await one(`SELECT provider_person_id, provider_name FROM orphan_care WHERE person_id = 'lg-o-21'`)).toEqual({ provider_person_id: null, provider_name: 'وصي من خارج السجل' });
    const file = await one<any>(`SELECT * FROM orphan_file WHERE person_id = 'lg-m-16'`);
    expect(file).toMatchObject({ pay_method: 'wallet', pay_institution: 'جوال باي', guardian_phone: '0599000002', guardian_phone2: '0599000003', guardian_national_id_enc: null, needs_review: 1 });
    expect(file.account_enc).not.toContain('0599123456');
    expect(await decryptField(file.account_enc, env.ID_ENC_KEY)).toBe('محفظة جوال باي 0599123456');
    expect(await decryptField(file.address_current_enc, env.ID_ENC_KEY)).toBe('عنوان حالي');
    const file2 = await one<any>(`SELECT * FROM orphan_file WHERE person_id = 'lg-o-21'`);
    expect(await decryptField(file2.guardian_national_id_enc, env.ID_ENC_KEY)).toBe('500000021');
    expect(file2.address_origin_enc).toBeNull();
    // National IDs are encrypted; health is marked for review.
    expect(await decryptField((await one<any>(`SELECT national_id_enc FROM persons WHERE id = 'lg-h-1'`)).national_id_enc, env.ID_ENC_KEY)).toBe('900000010');
    expect(await one(`SELECT chronic_illness, needs_review FROM person_health WHERE person_id = 'lg-h-1'`)).toEqual({ chronic_illness: 'سكري', needs_review: 1 });
    expect(await one(`SELECT chronic_illness FROM person_health WHERE person_id = 'lg-m-16'`)).toEqual({ chronic_illness: 'نعم' });
    // Displacement (owner decision): governorate and area from the text, full text kept in the note; unknown place goes to the admin notes.
    expect(await one(`SELECT governorate, area, status, note FROM household_status WHERE household_id = 'lg-hh-1'`))
      .toEqual({ governorate: 'khanyounis', area: 'مواصي خانيونس', status: 'tent', note: 'من النظام القديم: مكان النزوح: مواصي خانيونس · السكن الحالي: خيمة' });
    expect(await one(`SELECT governorate, status FROM household_status WHERE household_id = 'lg-hh-2'`)).toEqual({ governorate: 'north', status: 'home' });
    expect(await one(`SELECT COUNT(*) AS n FROM household_status WHERE household_id = 'lg-hh-3'`)).toEqual({ n: 0 });
    expect((await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-3'`))!.admin_notes).toContain('مكان النزوح: مكان لا يُعرف');
    expect(await one(`SELECT action FROM audit_log WHERE id = 'lg-import-test1'`)).toEqual({ action: 'legacy.import' });
  });

  it('imports war damage, a woman head\'s pregnancy, other relations and the guardian\'s birth date, and fills them on a re-run', async () => {
    const enc = await makeEnc(env.ID_ENC_KEY);
    const orphan = (id: number, o: Record<string, unknown>) => ({ id, family_id: 50, orphan_name: `يتيم ${id}`, orphan_id: `7000000${id}`, orphan_birth_date: '2017-01-01', gender: 'male',
      father_name: 'أب ب', father_id: '600000050', martyrdom_date: '2024-01-01', martyrdom_type: 'war_2023', bank_account_number: '', account_holder_name: '', current_address: '', original_address: '',
      mobile_number: '', backup_mobile_number: '', ...o });
    const src = {
      users: [{ id: 50, gender: 'male' }, { id: 51, gender: 'female' }],
      families: [
        fam(50, { war_damage_2023: true, war_damage_description: 'total_destruction_uninhabitable', wife_birth_date: null }),
        fam(51, { wife_name: '', wife_id: '', wife_pregnant: true, social_status: 'widowed' }),
      ],
      members: [{ id: 60, family_id: 50, full_name: 'جدة ب', member_id: '700000060', gender: 'female', relationship: 'grandmother' }],
      orphans: [
        orphan(70, { guardian_name: 'وصي ب', guardian_id: '500000070', guardian_birth_date: '1980-01-01' }), // not in the registry: a note
        orphan(71, { guardian_name: 'زوجة 50', guardian_id: '800000050', guardian_birth_date: '1976-03-03' }), // the wife: her empty birth date is filled
      ],
    };
    const check = async () => {
      expect(await one(`SELECT war_damage FROM household_profile WHERE household_id = 'lg-hh-50'`)).toEqual({ war_damage: 'total' });
      expect(await one(`SELECT pregnant FROM person_health WHERE person_id = 'lg-h-51'`)).toEqual({ pregnant: 1 });
      expect(await one(`SELECT notes FROM persons WHERE id = 'lg-m-60'`)).toEqual({ notes: 'صلته بالأسرة في النظام القديم: جدة' });
      expect(await one(`SELECT notes FROM orphan_care WHERE person_id = 'lg-o-70'`)).toEqual({ notes: 'تاريخ ميلاد الوصي في النظام القديم: 1980-01-01' });
      expect(await one(`SELECT birth_date FROM persons WHERE id = 'lg-w-50'`)).toEqual({ birth_date: '1976-03-03' });
    };
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'gap1' } }));
    await check();
    // The same rows as an earlier import left them, without these values: the next run fills them.
    await env.DB.batch([
      env.DB.prepare(`UPDATE household_profile SET war_damage = NULL WHERE household_id = 'lg-hh-50'`), env.DB.prepare(`UPDATE person_health SET pregnant = 0 WHERE person_id = 'lg-h-51'`),
      env.DB.prepare(`UPDATE persons SET notes = NULL WHERE id = 'lg-m-60'`), env.DB.prepare(`UPDATE orphan_care SET notes = NULL WHERE person_id = 'lg-o-70'`),
      env.DB.prepare(`UPDATE persons SET birth_date = NULL WHERE id = 'lg-w-50'`),
    ]);
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'gap2' } }));
    await check();
    // The note an earlier import wrote with the English damage code is taken out; other lines stay.
    const old = 'متضرر من الحرب في النظام القديم: total_destruction_uninhabitable. حدد درجة الضرر';
    await env.DB.prepare(`UPDATE household_profile SET admin_notes = ? WHERE household_id = 'lg-hh-50'`).bind(`ملاحظة من اللجنة\n${old}`).run();
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'gap2b' } }));
    expect(await one(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-50'`)).toEqual({ admin_notes: 'ملاحظة من اللجنة' });
    await env.DB.prepare(`UPDATE household_profile SET admin_notes = ? WHERE household_id = 'lg-hh-50'`).bind(old).run();
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'gap2c' } }));
    expect(await one(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-50'`)).toEqual({ admin_notes: null });
    // A value set in the app is never overwritten.
    await env.DB.prepare(`UPDATE household_profile SET war_damage = 'partial' WHERE household_id = 'lg-hh-50'`).run();
    await runSql(toSql(await transform(src, enc), { auditMeta: { runId: 'gap3' } }));
    expect(await one(`SELECT war_damage FROM household_profile WHERE household_id = 'lg-hh-50'`)).toEqual({ war_damage: 'partial' });
  });

  it('reads a word in place of a wife\'s name as no wife', () => {
    for (const n of ['ارمل', 'ارمله  شهيد', 'ارمل الزوجه شهيده', 'زوجه شهيد', 'مطلقه', 'لا يوجد', 'أرملة']) expect(placeholderName(n)).not.toBeNull();
    for (const n of ['هالة ارمله', 'سمر', 'ارملة سمير', '', 'كارمل']) expect(placeholderName(n)).toBeNull();
  });

  it('removes a wife imported from a word in place of her name and merges a late father imported twice, unless touched in the app', async () => {
    const enc = await makeEnc(env.ID_ENC_KEY);
    const orphan = (id: number, o: Record<string, unknown>) => ({ id, family_id: 80, orphan_name: `يتيم ${id}`, orphan_id: `7100000${id}`, orphan_birth_date: '2017-01-01', gender: 'male',
      guardian_name: 'زوجة 80', guardian_id: '800000080', father_name: 'أب د', father_id: '610000080', martyrdom_date: '2024-02-02', martyrdom_type: 'war_2023',
      bank_account_number: '', account_holder_name: '', current_address: '', original_address: '', mobile_number: '', backup_mobile_number: '', ...o });
    const src = (names: Record<number, string>, secondFather: string) => ({
      users: [{ id: 80, gender: 'male' }, { id: 81, gender: 'male' }, { id: 82, gender: 'male' }],
      families: [fam(80, { wife_name: names[80] }), fam(81, { wife_name: names[81], social_status: 'widowed' }), fam(82, { wife_name: names[82], social_status: 'widowed' })],
      members: [{ id: 85, family_id: 80, full_name: 'ابن د', member_id: '710000085', gender: 'male', relationship: 'son' }],
      orphans: [orphan(90, {}), orphan(91, { father_name: secondFather, father_id: '610000091' })],
    });
    // The rows as the earlier import left them: real-looking wives, two fathers for the two siblings.
    await runSql(toSql(await transform(src({ 80: 'زوجة 80', 81: 'زوجة 81', 82: 'زوجة 82' }, 'أب د ثان'), enc), { auditMeta: { runId: 'ph1' } }));
    expect(await one(`SELECT mother_id FROM persons WHERE id = 'lg-m-85'`)).toEqual({ mother_id: 'lg-w-80' });
    expect(await one(`SELECT provider_person_id FROM orphan_care WHERE person_id = 'lg-o-90'`)).toEqual({ provider_person_id: 'lg-w-80' });
    expect(await one(`SELECT father_id FROM persons WHERE id = 'lg-o-91'`)).toEqual({ father_id: 'lg-of-91' });
    await env.DB.batch(['lg-w-80', 'lg-w-81', 'lg-w-82'].map((id) => env.DB.prepare(`UPDATE persons SET full_name = 'ارمل' WHERE id = ?`).bind(id)));
    await env.DB.prepare(`INSERT INTO audit_log (id, actor_id, action, entity, entity_id) VALUES ('t-ph', NULL, 'person.update', 'person', 'lg-w-82')`).run(); // touched in the app

    const result = await transform(src({ 80: 'لا يوجد', 81: 'ارمل', 82: 'ارمله شهيد' }, 'أب د'), enc);
    await runSql(toSql(result, { auditMeta: { runId: 'ph2' } }));
    expect(await one(`SELECT id FROM persons WHERE id = 'lg-w-80'`)).toBeNull();
    expect(await one(`SELECT id FROM persons WHERE id = 'lg-w-81'`)).toBeNull();
    expect(await one(`SELECT id FROM marriages WHERE id = 'lg-mar-81'`)).toBeNull();
    expect(await one(`SELECT id FROM houses WHERE id = 'lg-ho-80'`)).toBeNull();
    expect(await one(`SELECT mother_id, father_id FROM persons WHERE id = 'lg-m-85'`)).toEqual({ mother_id: null, father_id: 'lg-h-80' });
    expect(await one(`SELECT provider_person_id FROM orphan_care WHERE person_id = 'lg-o-90'`)).toEqual({ provider_person_id: null });
    expect(await one(`SELECT id FROM persons WHERE id = 'lg-w-82'`)).toEqual({ id: 'lg-w-82' }); // kept: edited in the app
    expect((await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-81'`))!.admin_notes).toContain('مكتوب في خانة الزوجة في النظام القديم: ارمل');
    expect((await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-82'`))!.admin_notes).toContain('قد يكون الملف للمرأة نفسها');
    expect(await one(`SELECT father_id FROM persons WHERE id = 'lg-o-91'`)).toEqual({ father_id: 'lg-of-90' });
    expect(await one(`SELECT id FROM persons WHERE id = 'lg-of-91'`)).toBeNull();
    expect(await one(`SELECT notes FROM persons WHERE id = 'lg-of-90'`)).toEqual({ notes: 'في سجل الأيتام القديم رقمان مختلفان لهوية هذا الأب: تحقق من رقم هويته' });

    // A third run changes nothing more, and the note is not added twice.
    await runSql(toSql(result, { auditMeta: { runId: 'ph3' } }));
    const notes = (await one<{ admin_notes: string }>(`SELECT admin_notes FROM household_profile WHERE household_id = 'lg-hh-81'`))!.admin_notes;
    expect(notes.split('مكتوب في خانة الزوجة').length).toBe(2);
    // A fresh import of the same rows makes neither record.
    expect(result.rows.persons.some((p: { id: string }) => ['lg-w-80', 'lg-w-81', 'lg-w-82', 'lg-of-91'].includes(p.id))).toBe(false);
  });
});
