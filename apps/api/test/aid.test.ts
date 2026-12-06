import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';
import { addDaysIso, dueDateFromMonth } from '@abutair/shared';

beforeAll(seedRegistry);
const count = async (sql: string, ...p: unknown[]) => (await env.DB.prepare(sql).bind(...p).first<{ n: number }>())!.n;
const profile = { phonePrimary: '0599123456', phoneSecondary: null, originArea: 'بيت حانون', abroadCountry: null, landmark: 'قرب مسجد الهدى', warDamage: 'partial' };

describe('household profile and priority', () => {
  it('the head edits contact and damage; admin fields stay hidden from them', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/households/h-2/profile', { method: 'PUT', token: head.token, body: profile })).status).toBe(200);
    const mine = (await api('/households/h-2/profile', { token: head.token })).json;
    expect(mine).toMatchObject({ phonePrimary: '0599123456', warDamage: 'partial', originArea: 'بيت حانون', landmark: 'قرب مسجد الهدى' });
    expect((await api('/households/h-2/profile', { method: 'PUT', token: head.token, body: { ...profile, landmark: 'ش'.repeat(61) } })).json.fields.landmark).toBeTruthy();
    expect(mine.admin).toBeUndefined();
    expect((await api('/households/h-1/profile', { method: 'PUT', token: head.token, body: profile })).status).toBe(403);
    const bad = await api('/households/h-2/profile', { method: 'PUT', token: head.token, body: { ...profile, phonePrimary: 'abc' } });
    expect(bad.status).toBe(400); expect(bad.json.fields.phonePrimary).toBeTruthy();
  });
  it('phones are hidden from members and other branches', async () => {
    const m = await makeUser('member');
    expect((await api('/households/h-2/profile', { token: m.token })).status).toBe(403);
    const rep1 = await makeUser('branch_rep', { branchId: B1 });
    expect((await api('/households/h-2/profile', { token: rep1.token })).status).toBe(403);
  });
  it('suggests a priority from the registry, and only the rep or high committee sets it', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const p = (await api('/households/h-1/profile', { token: rep.token })).json;
    // Two orphans (3) + widows (2) = 5 → priority 2.
    expect(p.admin.suggested).toMatchObject({ priority: 2, score: 5 });
    expect(p.admin.suggested.reasons).toContain('أرملة في الأسرة');
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/admin/households/h-2/priority', { method: 'PUT', token: head.token, body: { priority: 1 } })).status).toBe(403);
    expect((await api('/admin/households/h-2/priority', { method: 'PUT', token: rep.token, body: { priority: 1 } })).status).toBe(403);
    const r = await api('/admin/households/h-1/priority', { method: 'PUT', token: rep.token, body: { priority: 2, adminNotes: 'زيارة ميدانية' } });
    expect(r.status).toBe(200); expect(r.json.admin).toMatchObject({ priority: 2, adminNotes: 'زيارة ميدانية' });
    expect((await api('/admin/households/h-1/priority', { method: 'PUT', token: rep.token, body: { priority: 9 } })).status).toBe(400);
  });
});

describe('health (sensitive)', () => {
  it('the branch rep records it; pregnancy only for women; values never reach the audit log', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const ok = await api('/admin/persons/p-c1/health', { method: 'PUT', token: rep.token, body: { chronicIllness: 'ربو', disability: null, warInjury: null, pregnant: false } });
    expect(ok.status).toBe(200); expect(ok.json.chronicIllness).toBe('ربو');
    const male = await api('/admin/persons/p-c3/health', { method: 'PUT', token: rep.token, body: { pregnant: true } });
    expect(male.status).toBe(400); expect(male.json.fields.pregnant).toBeTruthy();
    expect((await api('/admin/persons/p-w1/health', { method: 'PUT', token: rep.token, body: { pregnant: true } })).status).toBe(200);
    const rep2 = await makeUser('branch_rep', { branchId: B2 });
    expect((await api('/admin/persons/p-c1/health', { method: 'PUT', token: rep2.token, body: { chronicIllness: 'x' } })).status).toBe(403);
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE meta LIKE '%ربو%'`)).toBe(0);
  });
  it('members cannot read it; committee reads are audited; the head reads their own without an audit entry', async () => {
    const m = await makeUser('member');
    expect((await api('/persons/p-c1/health', { token: m.token })).status).toBe(403);
    const oc = await makeUser('orphans_committee');
    expect((await api('/persons/p-c1/health', { token: oc.token })).json.chronicIllness).toBe('ربو');
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'health.view' AND actor_id = ?`, oc.userId)).toBe(1);
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/persons/p-c4/health', { token: head.token })).json).toMatchObject({ chronicIllness: null, pregnant: false });
    expect((await api('/persons/p-c1/health', { token: head.token })).status).toBe(403);
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'health.view' AND actor_id = ?`, head.userId)).toBe(0);
  });
});

describe('aid requests', () => {
  it('head asks, own-branch rep answers, the head is notified', async () => {
    const m = await makeUser('member');
    expect((await api('/aid-requests', { token: m.token, body: { type: 'medical', description: 'نحتاج دواء ضغط شهريًا' } })).status).toBe(403);
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/aid-requests', { token: head.token, body: { type: 'medical', description: 'قصير' } })).status).toBe(400);
    const r = await api('/aid-requests', { token: head.token, body: { type: 'damage', description: 'تضرر سقف البيت ونحتاج شادر' } });
    expect(r.status).toBe(201);
    const rep2 = await makeUser('branch_rep', { branchId: B2 });
    const rep1 = await makeUser('branch_rep', { branchId: B1 });
    expect((await api('/admin/aid-requests', { token: rep2.token })).json.map((x: any) => x.id)).toContain(r.json.id);
    expect((await api('/admin/aid-requests', { token: rep1.token })).json.map((x: any) => x.id)).not.toContain(r.json.id);
    expect((await api(`/admin/aid-requests/${r.json.id}/decide`, { token: rep1.token, body: { status: 'approved' } })).status).toBe(403);
    expect((await api(`/admin/aid-requests/${r.json.id}/decide`, { token: rep2.token, body: { status: 'approved', response: 'سنوفر شادرًا الأسبوع القادم' } })).status).toBe(200);
    const mine = (await api('/my-aid', { token: head.token })).json;
    expect(mine.requests[0]).toMatchObject({ status: 'approved', response: 'سنوفر شادرًا الأسبوع القادم' });
    const n = (await api('/notifications', { token: head.token })).json;
    expect(n.unread).toBe(1); expect(n.items[0].title).toBe('تمت الموافقة على طلب المساعدة');
    expect((await api(`/admin/aid-requests/${r.json.id}/decide`, { token: rep2.token, body: { status: 'done' } })).status).toBe(200);
    expect((await api(`/admin/aid-requests/${r.json.id}/decide`, { token: rep2.token, body: { status: 'rejected' } })).status).toBe(409);
  });
  it('allows at most three pending requests per household', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    for (let i = 0; i < 3; i++) await api('/aid-requests', { token: head.token, body: { type: 'financial', description: `طلب مساعدة رقم ${i} للأسرة` } });
    expect((await api('/aid-requests', { token: head.token, body: { type: 'financial', description: 'طلب رابع لا يجب قبوله' } })).status).toBe(409);
  });
});

describe('aid campaigns', () => {
  let campaignId = '';
  it('a rep runs campaigns for their branch only', async () => {
    const rep1 = await makeUser('branch_rep', { branchId: B1 });
    const base = { title: 'توزيع سلال', kind: 'food', date: '2026-12-20', place: 'مدرسة الإيواء', notes: null };
    expect((await api('/admin/aid/campaigns', { token: rep1.token, body: { ...base, branchId: null } })).status).toBe(403);
    expect((await api('/admin/aid/campaigns', { token: rep1.token, body: { ...base, branchId: B2 } })).status).toBe(403);
    const c = await api('/admin/aid/campaigns', { token: rep1.token, body: { ...base, branchId: B1 } });
    expect(c.status).toBe(201);
    // The filter cannot leave the campaign's branch.
    const add = await api(`/admin/aid/campaigns/${c.json.id}/recipients`, { token: rep1.token, body: { filter: { branchId: B2 } } });
    expect(add.json.matched).toBe(1);
    const d = (await api(`/admin/aid/campaigns/${c.json.id}`, { token: rep1.token })).json;
    expect(d.recipients.map((r: any) => r.householdId)).toEqual(['h-1']);
  });
  it('family-wide campaign: filter, mark by branch, notify, report, close', async () => {
    const hc = await makeUser('high_committee');
    await api('/households/h-1/status', { method: 'PUT', token: hc.token, body: { governorate: 'khanyounis', area: null, status: 'tent', needs: ['food'], note: null } });
    const c = await api('/admin/aid/campaigns', { token: hc.token, body: { title: 'سلال الشتاء', kind: 'food', date: '2026-12-22', place: null, branchId: null, notes: 'أحضر الهوية' } });
    campaignId = c.json.id;
    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients`, { token: hc.token, body: { filter: { livingStatus: 'tent' } } })).json.matched).toBe(1);
    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients`, { token: hc.token, body: { householdIds: ['h-2', 'h-1', 'nope'] } })).json.counts.total).toBe(2);

    const rep1 = await makeUser('branch_rep', { branchId: B1 }); const rep2 = await makeUser('branch_rep', { branchId: B2 });
    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients/h-2`, { method: 'PATCH', token: rep1.token, body: { status: 'received' } })).status).toBe(403);
    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients/h-2`, { method: 'PATCH', token: rep2.token, body: { status: 'received' } })).status).toBe(200);
    const seen = (await api(`/admin/aid/campaigns/${campaignId}`, { token: rep1.token })).json;
    expect(seen.recipients.map((r: any) => r.householdId)).toEqual(['h-1']);
    expect(seen.counts).toMatchObject({ total: 1, pending: 1 });
    expect((await api(`/admin/aid/campaigns/${campaignId}/notify`, { token: rep1.token, body: {} })).status).toBe(403);

    const member = await makeUser('member', { personId: 'p-c3' });
    const sent = (await api(`/admin/aid/campaigns/${campaignId}/notify`, { token: hc.token, body: {} })).json;
    expect(sent).toMatchObject({ households: 1, users: 1 }); // h-2 already received, so only h-1
    const inbox = (await api('/notifications', { token: member.token })).json;
    expect(inbox.items[0]).toMatchObject({ title: 'سلة غذائية: سلال الشتاء', kind: 'campaign', refId: campaignId });
    expect(inbox.items[0].body).toContain('أحضر الهوية');
    expect((await api('/notifications/read', { token: member.token, body: {} })).status).toBe(200);
    expect((await api('/notifications', { token: member.token })).json.unread).toBe(0);
    expect((await api('/my-aid', { token: member.token })).json.campaigns.map((x: any) => x.id)).toContain(campaignId);
    expect((await api('/my-aid', { token: member.token })).json.requests).toEqual([]); // request texts are for the head only

    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients/h-2`, { method: 'DELETE', token: hc.token })).status).toBe(409);
    const csv = await api(`/admin/export?kind=campaign&id=${campaignId}`, { token: hc.token });
    expect(String(csv.json)).toContain('استلم');
    expect((await api(`/admin/aid/campaigns/${campaignId}`, { method: 'PATCH', token: hc.token, body: { status: 'closed' } })).status).toBe(200);
    expect((await api(`/admin/aid/campaigns/${campaignId}/recipients/h-1`, { method: 'PATCH', token: hc.token, body: { status: 'received' } })).status).toBe(409);
  });
  it('heads and members cannot reach campaign admin', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    expect((await api('/admin/aid/campaigns', { token: head.token })).status).toBe(403);
  });
});

describe('targeted notifications', () => {
  it('follow the sender\'s scope', async () => {
    const rep1 = await makeUser('branch_rep', { branchId: B1 });
    const msg = { title: 'اجتماع الفرع', body: 'يوم الجمعة بعد العصر' };
    expect((await api('/admin/notify', { token: rep1.token, body: { ...msg, audience: { kind: 'all' } } })).status).toBe(403);
    expect((await api('/admin/notify', { token: rep1.token, body: { ...msg, audience: { kind: 'branch', branchId: B2 } } })).status).toBe(403);
    expect((await api('/admin/notify', { token: rep1.token, body: { ...msg, audience: { kind: 'households', householdIds: ['h-1', 'h-2'] } } })).status).toBe(403);
    expect((await api('/admin/notify', { token: rep1.token, body: { ...msg, audience: { kind: 'filter', filter: { branchId: B2 } } } })).status).toBe(403);
    const mine = await makeUser('member', { branchId: B1, personId: 'p-c1' });
    expect((await api('/admin/notify', { token: rep1.token, body: { ...msg, audience: { kind: 'filter', filter: {} } } })).json.users).toBeGreaterThanOrEqual(1);
    expect((await api('/notifications', { token: mine.token })).json.items.map((x: any) => x.title)).toContain('اجتماع الفرع');
    const hc = await makeUser('high_committee');
    expect((await api('/admin/notify', { token: hc.token, body: { ...msg, audience: { kind: 'all' } } })).status).toBe(200);
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'notify.send'`)).toBeGreaterThanOrEqual(2);
  });
});

describe('completeness, needs bands, export columns, family file, occupation', () => {
  it('completeness counts what is missing, scoped to the rep\'s branch', async () => {
    const hc = await makeUser('high_committee');
    const all = (await api('/admin/completeness', { token: hc.token })).json;
    expect(all.total).toBeGreaterThanOrEqual(2);
    const h1 = all.rows.find((r: any) => r.householdId === 'h-1');
    expect(h1.missing).toContain('phone');
    const rep = await makeUser('branch_rep', { branchId: B2 });
    const mine = (await api('/admin/completeness', { token: rep.token })).json;
    expect(mine.total).toBe(1);
    expect((await api('/admin/completeness', { token: (await makeUser('member')).token })).status).toBe(403);
  });
  it('the needs dashboard counts children by age band and pregnancies', async () => {
    const oc = await makeUser('orphans_committee');
    const n = (await api('/admin/needs', { token: oc.token })).json;
    expect(Object.values(n.childrenByAge as Record<string, number>).reduce((s, v) => s + v, 0)).toBe(3);
    expect(n.pregnant).toBe(1);
  });
  it('D72: pregnancy month and breastfeeding stop by themselves, and the dashboard counts them', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 }); const oc = await makeUser('orphans_committee');
    const t = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Gaza' }).format(new Date());
    const put = (body: Record<string, unknown>) => api('/admin/persons/p-w1/health', { method: 'PUT', token: rep.token, body });
    const r = await put({ pregnant: true, dueDate: dueDateFromMonth(6, t) });
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ pregnantNow: true, pregnancyMonth: 6, pregnancyOverdue: false });
    // Ten days past the due date: still counted, and flagged for the rep.
    expect((await put({ pregnant: true, dueDate: addDaysIso(t, -10) })).json).toMatchObject({ pregnantNow: true, pregnancyOverdue: true });
    let n = (await api('/admin/needs', { token: oc.token })).json;
    expect(n.pregnant).toBe(1); expect(n.pregnancyOverdue).toBe(1);
    // Past the grace period it stops counting without anyone changing it.
    await env.DB.prepare(`UPDATE person_health SET due_date = ? WHERE person_id = 'p-w1'`).bind(addDaysIso(t, -40)).run();
    n = (await api('/admin/needs', { token: oc.token })).json;
    expect(n.pregnant).toBe(0);
    // Breastfeeding for two years from the baby's birth.
    expect((await put({ pregnant: false, nursingSince: addDaysIso(t, -100) })).json).toMatchObject({ nursing: true, pregnantNow: false, dueDate: null });
    n = (await api('/admin/needs', { token: oc.token })).json;
    expect(n.nursing).toBe(1);
    // Impossible dates are refused; a man cannot be recorded as breastfeeding.
    expect((await put({ pregnant: true, dueDate: addDaysIso(t, 400) })).json.fields.dueDate).toBeTruthy();
    expect((await put({ nursingSince: addDaysIso(t, 3) })).json.fields.nursingSince).toBeTruthy();
    expect((await api('/admin/persons/p-c3/health', { method: 'PUT', token: rep.token, body: { nursingSince: t } })).status).toBe(400);
    await put({ pregnant: true }); // back as the other tests expect
  });
  it('exports chosen columns and ignores unknown ones', async () => {
    const hc = await makeUser('high_committee');
    const r = await api('/admin/export?kind=households&cols=head,phone,priority,landmark,bogus', { token: hc.token });
    const lines = String(r.json).replace('﻿', '').split('\r\n');
    expect(lines[0]).toBe('رب الأسرة,الهاتف,الأولوية,أقرب معلم');
    expect(lines.some((l) => l.includes('قرب مسجد الهدى'))).toBe(true);
    expect(lines.some((l) => l.includes('0599123456'))).toBe(true);
  });
  it('the family file is for the high committee and is audited', async () => {
    for (const role of ['branch_rep', 'orphans_committee'] as const) {
      const u = await makeUser(role, { branchId: B1 });
      expect((await api('/admin/households/h-1/file', { token: u.token })).status).toBe(403);
    }
    const hc = await makeUser('high_committee');
    const f = (await api('/admin/households/h-1/file', { token: hc.token })).json;
    expect(f.household.head.id).toBe('p-f1');
    expect(f.health['p-c1'].chronicIllness).toBe('ربو');
    expect(f.profile.admin.priority).toBe(2);
    expect(await count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'household.file'`)).toBe(1);
  });
  it('stores an occupation', async () => {
    const hc = await makeUser('high_committee');
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: hc.token, body: { occupation: 'معلم' } })).status).toBe(200);
    expect((await api('/persons/p-f2', { token: hc.token })).json.occupation).toBe('معلم');
  });
  it('D71: a person\'s notes reach only those who edit the person', async () => {
    const hc = await makeUser('high_committee');
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: hc.token, body: { notes: 'صلته بالأسرة في النظام القديم: جدة' } })).status).toBe(200);
    expect((await api('/persons/p-f2', { token: hc.token })).json.notes).toBe('صلته بالأسرة في النظام القديم: جدة');
    const head = await makeUser('head', { personId: 'p-f2' }); // sees his own household in full, but does not edit the registry
    const seen = await api('/persons/p-f2', { token: head.token });
    expect(seen.json.detailLevel).toBe('full');
    expect(seen.json.notes).toBeUndefined();
  });
  it('corrects whether a person is from the family', async () => {
    const hc = await makeUser('high_committee');
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: hc.token, body: { isFamilyMember: false } })).status).toBe(200);
    expect((await api('/persons/p-f2', { token: hc.token })).json.isFamilyMember).toBe(false);
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: hc.token, body: { isFamilyMember: true } })).status).toBe(200);
    expect((await api('/persons/p-f2', { token: hc.token })).json.isFamilyMember).toBe(true);
  });
  it('a PATCH of one field leaves the other fields as they were', async () => {
    const hc = await makeUser('high_committee');
    expect((await api('/admin/persons/p-c4', { method: 'PATCH', token: hc.token, body: { notes: 'ملاحظة' } })).status).toBe(200);
    const p = await env.DB.prepare('SELECT birth_date, father_id, gender, notes FROM persons WHERE id = ?').bind('p-c4').first();
    expect(p).toEqual({ birth_date: '2016-01-01', father_id: 'p-f2', gender: 'm', notes: 'ملاحظة' });
  });
  it('deleting an account removes its notifications', async () => {
    const u = await makeUser('member', { personId: 'p-c2', branchId: B1 });
    const hc = await makeUser('high_committee');
    await api('/admin/notify', { token: hc.token, body: { title: 'تجربة الحذف', body: '', audience: { kind: 'all' } } });
    expect(await count('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?', u.userId)).toBe(1);
    expect((await api('/me', { method: 'DELETE', token: u.token })).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?', u.userId)).toBe(0);
  });
});
