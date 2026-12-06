import { describe, expect, it } from 'vitest';
import { ageOn, orphanKind, isOrphan, isWidow, isSponsoredOn, endsWithinDays, normalizePhone, normalizeFirstName, kbaMatch, parseLooseDate, last4Digits, dueDateFromMonth, pregnancyMonth, pregnancyActive, pregnancyOverdue, nursingActive, addMonthsIso } from './rules';
import { canSeeHouseholdDetails, canReadOrphans, canPostAnnouncement, censusScope, type Actor } from './roles';

const T = '2026-12-05';
describe('ageOn', () => {
  it('counts birthdays correctly', () => {
    expect(ageOn('2008-12-05', T)).toBe(18);
    expect(ageOn('2008-12-06', T)).toBe(17);
    expect(ageOn('2020-01-01', T)).toBe(6);
  });
});
describe('orphanKind', () => {
  const base = { birthDate: '2015-03-01', vitalStatus: 'alive' as const, fatherStatus: 'alive' as const, motherStatus: 'alive' as const };
  it('father lost → father', () => expect(orphanKind({ ...base, fatherStatus: 'martyr' }, T)).toBe('father'));
  it('both lost → both', () => expect(orphanKind({ ...base, fatherStatus: 'deceased', motherStatus: 'martyr' }, T)).toBe('both'));
  it('mother only → mother, not counted as orphan', () => {
    const k = orphanKind({ ...base, motherStatus: 'deceased' }, T);
    expect(k).toBe('mother'); expect(isOrphan(k)).toBe(false);
  });
  it('18 or older → null', () => expect(orphanKind({ ...base, birthDate: '2008-12-05', fatherStatus: 'martyr' }, T)).toBeNull());
  it('unknown birth date → null', () => expect(orphanKind({ ...base, birthDate: null, fatherStatus: 'martyr' }, T)).toBeNull());
  it('unknown father → not an orphan', () => expect(orphanKind({ ...base, fatherStatus: null }, T)).toBeNull());
  it('the child themself deceased → null', () => expect(orphanKind({ ...base, vitalStatus: 'deceased', fatherStatus: 'martyr' }, T)).toBeNull());
  it('custom max age', () => expect(orphanKind({ ...base, birthDate: '2008-01-01', fatherStatus: 'martyr' }, T, 21)).toBe('father'));
});
describe('isWidow', () => {
  it('husband dead, no new marriage', () => expect(isWidow('f', 'alive', [{ status: 'active', husbandStatus: 'martyr', startDate: null }])).toBe(true));
  it('remarried', () => expect(isWidow('f', 'alive', [{ status: 'widowed', husbandStatus: 'deceased', startDate: '2010-01-01' }, { status: 'active', husbandStatus: 'alive', startDate: '2020-01-01' }])).toBe(false));
  it('divorced is not widow', () => expect(isWidow('f', 'alive', [{ status: 'divorced', husbandStatus: 'alive', startDate: null }])).toBe(false));
  it('men are not widows', () => expect(isWidow('m', 'alive', [{ status: 'widowed', husbandStatus: 'deceased', startDate: null }])).toBe(false));
});
describe('sponsorship', () => {
  it('active window', () => {
    expect(isSponsoredOn([{ status: 'active', startDate: '2026-01-01', endDate: null }], T)).toBe(true);
    expect(isSponsoredOn([{ status: 'active', startDate: '2026-01-01', endDate: '2026-11-30' }], T)).toBe(false);
    expect(isSponsoredOn([{ status: 'ended', startDate: '2026-01-01', endDate: null }], T)).toBe(false);
    expect(isSponsoredOn([{ status: 'active', startDate: '2027-01-01', endDate: null }], T)).toBe(false);
  });
  it('ending soon', () => {
    expect(endsWithinDays({ status: 'active', startDate: '2026-01-01', endDate: '2026-12-20' }, T, 30)).toBe(true);
    expect(endsWithinDays({ status: 'active', startDate: '2026-01-01', endDate: '2027-03-01' }, T, 30)).toBe(false);
  });
});
describe('normalizePhone', () => {
  it('local Jawwal/Ooredoo', () => { expect(normalizePhone('059 123 4567')).toBe('+970591234567'); expect(normalizePhone('0561234567')).toBe('+970561234567'); });
  it('Arabic-Indic digits', () => expect(normalizePhone('٠٥٩١٢٣٤٥٦٧')).toBe('+970591234567'));
  it('00 prefix', () => expect(normalizePhone('00972591234567')).toBe('+972591234567'));
  it('rejects junk', () => { expect(normalizePhone('abc')).toBeNull(); expect(normalizePhone('123')).toBeNull(); });
});
describe('roles', () => {
  const rep: Actor = { userId: 'u', role: 'branch_rep', branchId: 'b1', personId: null };
  const member: Actor = { userId: 'u', role: 'member', branchId: 'b1', personId: 'p', householdId: 'h1' };
  it('branch rep sees own branch only', () => { expect(canSeeHouseholdDetails(rep, 'b1')).toBe(true); expect(canSeeHouseholdDetails(rep, 'b2')).toBe(false); });
  it('member sees own household only', () => { expect(canSeeHouseholdDetails(member, 'b1', 'h1')).toBe(true); expect(canSeeHouseholdDetails(member, 'b1', 'h2')).toBe(false); });
  it('orphans hidden from members', () => expect(canReadOrphans(member, 'b1')).toBe(false));
  it('rep posts to own branch, not to all', () => { expect(canPostAnnouncement(rep, 'b1')).toBe(true); expect(canPostAnnouncement(rep, null)).toBe(false); });
  it('census scope', () => { expect(censusScope(member)).toBeNull(); expect(censusScope(rep)).toBe('branch'); });
});

import { ageBand, suggestPriority } from './rules';
describe('ageBand', () => {
  it('bands children for aid planning', () => {
    expect(ageBand('2025-12-06', T)).toBe('0-1');
    expect(ageBand('2024-12-05', T)).toBe('2-5');
    expect(ageBand('2020-12-06', T)).toBe('2-5');
    expect(ageBand('2020-12-05', T)).toBe('6-10');
    expect(ageBand('2011-01-01', T)).toBe('11-15');
    expect(ageBand('2010-12-05', T)).toBeNull();
    expect(ageBand(null, T)).toBeNull();
  });
});
describe('suggestPriority', () => {
  const none = { orphans: 0, widows: 0, living: null, healthCases: 0, pregnant: 0, under5: 0, members: 3, warDamage: null };
  it('ordinary household → 5 with no reasons', () => expect(suggestPriority(none)).toMatchObject({ priority: 5, score: 0, reasons: [] }));
  it('orphans, widow and tent → 1', () => {
    const r = suggestPriority({ ...none, orphans: 2, widows: 1, living: 'tent' });
    expect(r.priority).toBe(1); expect(r.score).toBe(7); expect(r.reasons).toContain('2 أيتام في الأسرة');
  });
  it('caps health points at 2', () => expect(suggestPriority({ ...none, healthCases: 5 }).score).toBe(2));
  it('partial damage and displaced → 4', () => expect(suggestPriority({ ...none, warDamage: 'partial', living: 'displaced' }).priority).toBe(4));
  it('large family with small children and pregnancy → 3', () => expect(suggestPriority({ ...none, members: 9, under5: 3, pregnant: 1 }).priority).toBe(3));
});

describe('registry questions', () => {
  it('normalizes Arabic first names', () => {
    expect(normalizeFirstName('فاطِمَة محمد')).toBe(normalizeFirstName('فاطمه'));
    expect(normalizeFirstName('أمل')).toBe(normalizeFirstName('امل'));
    expect(normalizeFirstName('عبد الله أحمد')).toBe(normalizeFirstName('عبدالله'));
    expect(normalizeFirstName('ليلى')).toBe(normalizeFirstName('ليلي'));
    expect(normalizeFirstName('')).toBe('');
  });
  it('matches numbers in Arabic or Latin digits, names against any expected value', () => {
    expect(kbaMatch('birthYear', ['1985'], '١٩٨٥')).toBe(true);
    expect(kbaMatch('birthYear', ['1985'], '1986')).toBe(false);
    expect(kbaMatch('childrenCount', ['3'], ' 3 ')).toBe(true);
    expect(kbaMatch('spouseName', ['زوجة أولى', 'سارة علي'], 'ساره')).toBe(true);
    expect(kbaMatch('motherName', ['مريم'], '')).toBe(false);
    expect(kbaMatch('motherName', [], 'مريم')).toBe(false);
  });
});

describe('login question helpers', () => {
  it('reads dates in either order and Arabic digits, and rejects impossible ones', () => {
    expect(parseLooseDate('21/3/1985')).toBe('1985-03-21');
    expect(parseLooseDate('1985-03-21')).toBe('1985-03-21');
    expect(parseLooseDate('٢١/٠٣/١٩٨٥')).toBe('1985-03-21');
    expect(parseLooseDate('31/2/1985')).toBeNull();
    expect(parseLooseDate('1985')).toBeNull();
  });
  it('takes the last four digits', () => {
    expect(last4Digits('٤٠٠١٢٣٤٥٦')).toBe('3456');
    expect(last4Digits(' 400-123-456 ')).toBe('3456');
  });
});

describe('D72 pregnancy month and breastfeeding', () => {
  const t = '2026-12-06';
  it('works out the due date from the month, and the month back from it', () => {
    expect(dueDateFromMonth(6, t)).toBe('2027-03-06');
    expect(dueDateFromMonth(9, t)).toBe(t);
    for (let m = 1; m <= 9; m++) expect(pregnancyMonth(dueDateFromMonth(m, t), t)).toBe(m);
    expect(pregnancyMonth('2026-11-01', t)).toBe(9); // past the due date
  });
  it('stops counting a pregnancy a month after the due date, and a breastfeeding mother after two years', () => {
    expect(pregnancyActive(true, null, t)).toBe(true);
    expect(pregnancyActive(true, '2026-11-10', t)).toBe(true);
    expect(pregnancyOverdue(true, '2026-11-10', t)).toBe(true);
    expect(pregnancyActive(true, '2026-11-01', t)).toBe(false);
    expect(pregnancyActive(false, '2027-01-01', t)).toBe(false);
    expect(nursingActive('2025-01-01', t)).toBe(true);
    expect(nursingActive('2024-12-06', t)).toBe(false);
    expect(nursingActive('2027-01-01', t)).toBe(false);
    expect(addMonthsIso('2027-01-31', 1)).toBe('2027-02-28');
  });
  it('a breastfeeding mother adds a point to the suggested priority', () => {
    const base = { orphans: 0, widows: 0, living: null, healthCases: 0, pregnant: 0, under5: 0, members: 3, warDamage: null };
    expect(suggestPriority({ ...base, nursing: 1 }).reasons).toContain('مرضعة في الأسرة');
  });
});
