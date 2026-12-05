import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, signIn, makeUser, seedRegistry, B1, B2 } from './helpers';
import { encryptField } from '../src/lib/crypto';

beforeAll(seedRegistry);

describe('auth (no SMS, DESIGN D41)', () => {
  it('rejects a malformed phone with a field error', async () => {
    const r = await api('/auth/register', { body: { phone: 'abcdefgh' } });
    expect(r.status).toBe(400); expect(r.json.fields.phone).toBeTruthy();
  });
  it('registers a new user as pending, with no SMS', async () => {
    const u = await signIn('0599000001');
    const me = await api('/me', { token: u.token });
    expect(me.json.status).toBe('pending'); expect(me.json.phone).toBe('+970599000001');
  });
  it('a pending squatter does not block the real owner: two pending accounts may share a number', async () => {
    const a = await signIn('0599000011'); const b = await signIn('0599000011');
    expect(a.userId).not.toBe(b.userId);
  });
  it('an active number cannot be registered again; a blocked number is refused', async () => {
    const u = await makeUser('member', { branchId: B1 });
    const again = await api('/auth/register', { body: { phone: u.phone } });
    expect(again.status).toBe(409); expect(again.json.error).toBe('phone_registered');
    await env.DB.prepare(`UPDATE users SET status = 'blocked' WHERE id = ?`).bind(u.userId).run();
    expect((await api('/auth/register', { body: { phone: u.phone } })).status).toBe(403);
  });
  it('pending users cannot read family data', async () => {
    const u = await signIn();
    expect((await api('/announcements', { token: u.token })).status).toBe(403);
    expect((await api('/branches', { token: u.token })).status).toBe(403);
  });
  it('refresh rotates; reusing an old refresh token revokes all sessions', async () => {
    const u = await signIn();
    const r1 = await api('/auth/refresh', { body: { refreshToken: u.refresh } });
    expect(r1.status).toBe(200);
    const reuse = await api('/auth/refresh', { body: { refreshToken: u.refresh } });
    expect(reuse.status).toBe(401);
    const r2 = await api('/auth/refresh', { body: { refreshToken: r1.json.tokens.refreshToken } });
    expect(r2.status).toBe(401);
  });
  it('sessions last 180 days', async () => {
    const u = await signIn();
    const s = await env.DB.prepare('SELECT expires_at FROM sessions WHERE user_id = ?').bind(u.userId).first<{ expires_at: string }>();
    const days = (Date.parse(s!.expires_at) - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(179); expect(days).toBeLessThan(181);
  });
  it('rejects garbage tokens', async () => {
    expect((await api('/me', { token: 'x.y.z' })).status).toBe(401);
    expect((await api('/me')).status).toBe(401);
  });
  it('join by branch stays pending; missing branch is a field error', async () => {
    const u = await signIn();
    const j = await api('/join', { token: u.token, body: { fullName: 'منضم جديد', branchId: B1 } });
    expect(j.json.status).toBe('pending');
    const missing = await api('/join', { token: u.token, body: { fullName: 'منضم جديد' } });
    expect(missing.status).toBe(400); expect(missing.json.fields.branchId).toBeTruthy();
  });
  it('blocked users are refused on their next request', async () => {
    const u = await signIn();
    await env.DB.prepare(`UPDATE users SET status = 'blocked' WHERE id = ?`).bind(u.userId).run();
    expect((await api('/me', { token: u.token })).status).toBe(401);
  });
});

describe('login by registry questions (DESIGN D42)', () => {
  // p-c3 «ابن كبير»: born 2002-01-01, mother «زوجة أولى», no spouse; national ID set below. Fake data, test DB only.
  beforeAll(async () => {
    await env.DB.prepare('UPDATE persons SET national_id_enc = ? WHERE id = ?').bind(await encryptField('400123456', env.ID_ENC_KEY), 'p-c3').run();
  });
  const right = { nationalIdLast4: '٣٤٥٦', birthDate: '1/1/2002', motherName: 'زوجه', spouseName: '' };
  const qlogin = (phone: string, answers: Record<string, string>) => api('/auth/questions/login', { body: { phone, answers } });

  it('right answers sign in, audit it and tell the account', async () => {
    const m = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const r = await qlogin(m.phone, right);
    expect(r.status).toBe(200); expect(r.json.status).toBe('active');
    expect((await api('/me', { token: r.json.tokens.accessToken })).json.id).toBe(m.userId);
    const n = await env.DB.prepare(`SELECT title FROM notifications WHERE user_id = ? AND kind = 'security'`).bind(m.userId).first<{ title: string }>();
    expect(n!.title).toBe('دخول من جهاز جديد');
    const a = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'question_login.use' AND entity_id = ?`).bind(m.userId).first<{ n: number }>();
    expect(a!.n).toBe(1);
  });
  it('one wrong answer fails with one generic message that names no field', async () => {
    const m = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const r = await qlogin(m.phone, { ...right, birthDate: '2/1/2002' });
    expect(r.status).toBe(400); expect(r.json.error).toBe('not_verified'); expect(r.json.fields).toBeUndefined();
    const unknown = await qlogin('0599000088', right);
    expect(unknown.status).toBe(400); expect(unknown.json.message).toBe(r.json.message);
  });
  it('3 wrong submissions lock the number for 24 hours; a rep grant lifts it and lets the next sign-in in once', async () => {
    const m = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    for (let i = 0; i < 3; i++) expect((await qlogin(m.phone, { ...right, motherName: 'خطأ' })).status).toBe(400);
    expect((await qlogin(m.phone, right)).status).toBe(429);
    expect((await api('/auth/register', { body: { phone: m.phone } })).status).toBe(409);
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await api(`/admin/users/${m.userId}/device-grant`, { token: rep.token, body: {} })).status).toBe(201);
    const g = await api('/auth/register', { body: { phone: m.phone } });
    expect(g.status).toBe(200); expect(g.json.status).toBe('active');
    expect((await api('/me', { token: g.json.tokens.accessToken })).json.id).toBe(m.userId);
    expect((await api('/auth/register', { body: { phone: m.phone } })).status).toBe(409); // single use
    expect((await qlogin(m.phone, right)).status).toBe(200); // lock lifted
  });
  it('without a national ID on record, birth date + mother + spouse are not enough (all visible to relatives)', async () => {
    // p-c1: born 2015, mother «زوجة أولى»; give him a spouse so three facts exist, none of them the ID.
    await env.DB.prepare(`INSERT OR IGNORE INTO marriages (id, husband_id, wife_id, status) VALUES ('m-test-c1', 'p-c1', 'p-c2', 'active')`).run();
    const m = await makeUser('member', { branchId: B1, personId: 'p-c1' });
    expect((await qlogin(m.phone, { birthDate: '1/1/2015', motherName: 'زوجة', spouseName: 'طفلة' })).status).toBe(400);
    await env.DB.prepare(`DELETE FROM marriages WHERE id = 'm-test-c1'`).run();
  });
  it('the rep can stop access: every session ends and question login stops until a new grant', async () => {
    const m = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const intruder = await qlogin(m.phone, right);
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await api(`/admin/users/${m.userId}/stop-access`, { token: rep.token, body: {} })).status).toBe(200);
    expect((await api('/auth/refresh', { body: { refreshToken: intruder.json.tokens.refreshToken } })).status).toBe(401);
    expect((await qlogin(m.phone, right)).status).toBe(429);
    await api(`/admin/users/${m.userId}/device-grant`, { token: rep.token, body: {} });
    expect((await api('/auth/register', { body: { phone: m.phone } })).status).toBe(200);
    const other = await makeUser('member', { branchId: B2 });
    expect((await api(`/admin/users/${other.userId}/stop-access`, { token: rep.token, body: {} })).status).toBe(403);
  });
  it('fewer than 3 facts on record is not enough, even with right answers', async () => {
    const m = await makeUser('member', { branchId: B1, personId: 'p-w2' }); // birth date + spouse only
    expect((await qlogin(m.phone, { birthDate: '1/1/1990', spouseName: 'أب' })).status).toBe(400);
    const none = await makeUser('member', { branchId: B1 }); // no registry person (joined by invite)
    expect((await qlogin(none.phone, right)).status).toBe(400);
  });
  it('admin accounts never sign in by questions; only the high committee can allow their device', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1, personId: 'p-c3' });
    expect((await qlogin(rep.phone, right)).status).toBe(400);
    const peer = await makeUser('branch_rep', { branchId: B1 });
    const other = await makeUser('member', { branchId: B2 });
    const member = await makeUser('member', { branchId: B1 });
    expect((await api(`/admin/users/${rep.userId}/device-grant`, { token: peer.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/users/${other.userId}/device-grant`, { token: peer.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/users/${member.userId}/device-grant`, { token: member.token, body: {} })).status).toBe(403);
    const list = await api('/admin/device-grants/users', { token: peer.token });
    expect(list.json.every((u: { role: string }) => u.role === 'member' || u.role === 'head')).toBe(true);
    const admin = await makeUser('high_committee', { branchId: B1 });
    expect((await api(`/admin/users/${rep.userId}/device-grant`, { token: admin.token, body: {} })).status).toBe(201);
    expect((await api('/auth/register', { body: { phone: rep.phone } })).status).toBe(200);
  });
  it('a grant expires, and blocking a user deletes it', async () => {
    const admin = await makeUser('high_committee', { branchId: B1 });
    const m = await makeUser('member', { branchId: B1 });
    await api(`/admin/users/${m.userId}/device-grant`, { token: admin.token, body: {} });
    await env.DB.prepare(`UPDATE device_grants SET expires_at = '2000-01-01T00:00:00Z' WHERE user_id = ?`).bind(m.userId).run();
    expect((await api('/auth/register', { body: { phone: m.phone } })).status).toBe(409);
    await api(`/admin/users/${m.userId}/device-grant`, { token: admin.token, body: {} });
    expect((await api(`/admin/users/${m.userId}`, { method: 'PATCH', token: admin.token, body: { status: 'blocked' } })).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM device_grants WHERE user_id = ?').bind(m.userId).first<{ n: number }>())!.n).toBe(0);
  });
  it('approving a request whose number already has an active account is refused', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const owner = await makeUser('member', { branchId: B1 });
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO users (id, phone) VALUES (?, (SELECT phone FROM users WHERE id = ?))').bind(id, owner.userId).run();
    await env.DB.prepare(`INSERT INTO join_requests (id, user_id, branch_id, full_name) VALUES ('jr-dup', ?, ?, 'منتحل')`).bind(id, B1).run();
    const r = await api('/admin/requests/join/jr-dup/decide', { token: rep.token, body: { decision: 'approve' } });
    expect(r.status).toBe(409); expect(r.json.error).toBe('phone_registered');
  });
});

describe('registry questions at join (helper for the rep only)', () => {
  it('lists questions without answers, stores only a score, and shows it to the rep', async () => {
    const u = await signIn();
    // p-w1 (زوجة أولى): born 1984, husband أب أول, children طفل أول + ابن كبير alive.
    const q = await api('/join/questions?personId=p-w1', { token: u.token });
    expect(q.json.questions.map((x: { key: string }) => x.key)).toEqual(['birthYear', 'spouseName', 'childrenCount']);
    expect(JSON.stringify(q.json)).not.toContain('1984');
    const j = await api('/join', { token: u.token, body: { fullName: 'زوجة أولى', branchId: B1, personId: 'p-w1', answers: { birthYear: '١٩٨٤', spouseName: 'أب', childrenCount: '5' } } });
    expect(j.status).toBe(200); expect(JSON.stringify(j.json)).not.toMatch(/kba|score/i);
    const row = await env.DB.prepare('SELECT kba_score, kba_total FROM join_requests WHERE id = ?').bind(j.json.requestId).first<{ kba_score: number; kba_total: number }>();
    expect(row).toEqual({ kba_score: 2, kba_total: 3 });
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const list = await api('/admin/requests', { token: rep.token });
    const item = list.json.find((r: { id: string }) => r.id === j.json.requestId);
    expect(item.subtitle).toContain('أجاب صحيحًا 2 من 3'); expect(item.phone).toBe(u.phone.replace(/^0/, '+970'));
  });
  it('after 3 scored requests a day for one person, further requests are accepted unscored', async () => {
    for (let i = 0; i < 4; i++) {
      const u = await signIn();
      const j = await api('/join', { token: u.token, body: { fullName: 'محاولة', branchId: B2, personId: 'p-c4', answers: { birthYear: '2016' } } });
      expect(j.status).toBe(200);
      const row = await env.DB.prepare('SELECT kba_total FROM join_requests WHERE id = ?').bind(j.json.requestId).first<{ kba_total: number | null }>();
      if (i < 3) expect(row!.kba_total).not.toBeNull(); else expect(row!.kba_total).toBeNull();
    }
  });
  it('claimed or dead people get no questions', async () => {
    const u = await signIn();
    expect((await api('/join/questions?personId=p-f1', { token: u.token })).json.questions).toEqual([]);
  });
});
