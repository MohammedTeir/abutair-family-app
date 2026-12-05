import { ANNOUNCEMENT_KINDS, CHANGE_KINDS, householdStatusSchema, achievementSchema, personUpdateSchema } from '@abutair/shared';
import { ANN, CHANGE_KIND } from '@/lib/labels';
import { anniversaryText } from '@/lib/memorial';
import { onlySent } from '@/lib/format';
import { chainPreview, candidateSubtitle } from '@/components/parent-search';
import { ICONS } from '@/components/icons-data';

describe('family features', () => {
  it('person edit sends only the fields the form set, not schema defaults that would wipe parents (D48)', () => {
    const input = { fullName: 'اسم كامل', vitalStatus: 'alive' };
    const parsed = personUpdateSchema.parse(input);
    expect(parsed).toHaveProperty('fatherId', null); // the schema fills it
    expect(onlySent(parsed, input)).toEqual({ fullName: 'اسم كامل', vitalStatus: 'alive' });
  });
  it('every announcement and change kind has an Arabic label and an existing icon', () => {
    for (const k of ANNOUNCEMENT_KINDS) { expect(ANN[k]?.label).toBeTruthy(); expect(ICONS[ANN[k].icon]).toBeTruthy(); }
    for (const k of CHANGE_KINDS) expect(CHANGE_KIND[k]).toBeTruthy();
  });
  it('anniversary text names the first year specially', () => {
    expect(anniversaryText({ id: '1', fullName: 'س', vitalStatus: 'martyr', deathDate: '2025-05-01', branchName: null, years: 1 })).toMatch(/^الذكرى الأولى · استُشهد/);
    expect(anniversaryText({ id: '1', fullName: 'س', vitalStatus: 'deceased', deathDate: null, branchName: null, years: 7 })).toBe('الذكرى 7 · توفي');
  });
  it('household status keeps area coarse and rejects unknown needs', () => {
    expect(householdStatusSchema.safeParse({ governorate: 'gaza', status: 'tent', area: 'ش'.repeat(41) }).success).toBe(false);
    expect(householdStatusSchema.safeParse({ governorate: 'gaza', status: 'tent', needs: ['gold'] }).success).toBe(false);
    expect(householdStatusSchema.parse({ governorate: 'rafah', status: 'shelter' })).toMatchObject({ needs: [], area: null });
  });
  it('tawjihi average must be between 50 and 100', () => {
    expect(achievementSchema.safeParse({ tawjihiAvg: 101 }).success).toBe(false);
    expect(achievementSchema.safeParse({ tawjihiAvg: 97.4 }).success).toBe(true);
  });
});

describe('parent links (D48)', () => {
  it('previews the lineage a link creates', () => {
    expect(chainPreview({ name: 'خالد', gender: 'm' }, 'father', { fullName: 'محمد', fatherName: 'أحمد', grandfatherName: null })).toBe('خالد ← ابن محمد ← ابن أحمد');
    expect(chainPreview({ name: 'سارة', gender: 'f' }, 'mother', { fullName: 'فاطمة', fatherName: 'علي', grandfatherName: null })).toBe('سارة ← أمها فاطمة بنت علي');
    expect(candidateSubtitle({ id: '1', fullName: 'محمد', fatherName: 'أحمد', grandfatherName: 'صالح', branchName: 'فرع أ', birthYear: 1950, vitalStatus: 'deceased' }, 'm'))
      .toBe('ابن أحمد بن صالح · فرع أ · مواليد 1950 · متوفى');
    expect(candidateSubtitle({ id: '1', fullName: 'محمد', fatherName: 'أحمد', grandfatherName: 'صالح', greatGrandfatherName: 'عمر', branchName: null }, 'm')).toBe('ابن أحمد بن صالح بن عمر');
    expect(chainPreview({ name: 'خالد', gender: 'm' }, 'father', { fullName: 'محمد', fatherName: 'أحمد', grandfatherName: 'صالح', greatGrandfatherName: 'عمر' })).toBe('خالد ← ابن محمد ← ابن أحمد ← ابن صالح ← ابن عمر');
    // A head's search has no birth year or status.
    expect(candidateSubtitle({ id: '1', fullName: 'محمد', fatherName: null, grandfatherName: null, branchName: null }, 'm')).toBe('لا تفاصيل أخرى في السجل');
  });
});
