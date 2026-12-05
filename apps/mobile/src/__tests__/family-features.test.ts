import { ANNOUNCEMENT_KINDS, CHANGE_KINDS, householdStatusSchema, achievementSchema } from '@abutair/shared';
import { ANN, CHANGE_KIND } from '@/lib/labels';
import { anniversaryText } from '@/lib/memorial';
import { ICONS } from '@/components/icons-data';

describe('family features', () => {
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
