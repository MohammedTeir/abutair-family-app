import { esc, familyFileHtml } from '@/lib/family-file';
import type { FamilyFile, PersonCard } from '@abutair/shared';

const card = (over: Partial<PersonCard>): PersonCard => ({ id: 'x', fullName: 'اسم', gender: 'm', birthDate: '2015-01-01', vitalStatus: 'alive', deathDate: null, relation: 'child', orphanKind: null, isWidow: false, sponsored: null, isFamilyMember: true, ...over });
const file = (over: Partial<FamilyFile> = {}): FamilyFile => ({
  generatedAt: '2026-12-05T10:00:00.000Z',
  household: { id: 'h', branchId: 'b', branchName: 'فرع أ', detailLevel: 'full', head: card({ id: 'p1', fullName: 'رب <b>الأسرة</b>', relation: 'head', vitalStatus: 'martyr' }),
    houses: [{ id: 'ho', motherId: 'w', motherName: 'زوجة أولى', members: [card({ id: 'c1', fullName: 'طفل', orphanKind: 'father', sponsored: false })] }], others: [] },
  profile: { householdId: 'h', phonePrimary: '0599123456', phoneSecondary: null, originArea: null, abroadCountry: null, landmark: 'قرب <مسجد>', warDamage: 'total', needsReview: false, updatedAt: null, admin: { priority: 1, adminNotes: null, suggested: { priority: 1, score: 7, reasons: [] } } },
  status: { householdId: 'h', governorate: 'khanyounis', area: 'المواصي', status: 'tent', needs: ['water'], note: null, updatedAt: '', updatedByName: null },
  health: { c1: { chronicIllness: 'ربو', disability: null, warInjury: null, pregnant: false, dueDate: null, nursingSince: null, pregnantNow: false, pregnancyMonth: null, pregnancyOverdue: false, nursing: false, needsReview: false, updatedAt: null } },
  occupations: { p1: 'معلم' }, ...over,
});

describe('family file (PDF)', () => {
  it('escapes every user-entered value', () => {
    expect(esc(`<script>"x" & 'y'</script>`)).toBe('&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
    const html = familyFileHtml(file());
    expect(html).not.toContain('<b>الأسرة</b>');
    expect(html).toContain('رب &lt;b&gt;الأسرة&lt;/b&gt;');
  });
  it('shows members, health, status, labels and a confidentiality warning', () => {
    const html = familyFileHtml(file());
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('مرض مزمن: ربو');
    expect(html).toContain('فاقد الأب، غير مكفول');
    expect(html).toContain('شهيد');
    expect(html).toContain('هدم كلي');
    expect(html).toContain('خيمة');
    expect(html).toContain('خان يونس، المواصي');
    expect(html).toContain('معلم');
    expect(html).toContain('قرب &lt;مسجد&gt;');
    expect(html).toContain('سري');
    expect(html).toContain('عدد الأفراد 2');
  });
  it('omits empty rows rather than printing blanks', () => {
    const html = familyFileHtml(file({ profile: null, status: null }));
    expect(html).not.toContain('<th>الهاتف</th>');
    expect(html).not.toContain('الاحتياجات</th><td>');
  });
});
