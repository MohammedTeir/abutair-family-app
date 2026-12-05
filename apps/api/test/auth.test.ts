import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, signIn, makeUser, seedRegistry, B1, B2 } from './helpers';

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

describe('one-time login codes', () => {
  it('a rep issues a code for a member of their branch; it works once', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const m = await makeUser('member', { branchId: B1 });
    const r = await api(`/admin/users/${m.userId}/login-code`, { token: rep.token, body: {} });
    expect(r.status).toBe(201); expect(r.json.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    const row = await env.DB.prepare('SELECT code_hash FROM login_codes WHERE user_id = ?').bind(m.userId).first<{ code_hash: string }>();
    expect(row!.code_hash).not.toContain(r.json.code.replace('-', '')); // only the hash is stored
    const ok = await api('/auth/code/login', { body: { phone: m.phone, code: r.json.code.toLowerCase() } });
    expect(ok.status).toBe(200); expect(ok.json.status).toBe('active');
    expect((await api('/me', { token: ok.json.tokens.accessToken })).json.id).toBe(m.userId);
    const again = await api('/auth/code/login', { body: { phone: m.phone, code: r.json.code } });
    expect(again.status).toBe(400); expect(again.json.fields.code).toBeTruthy();
    const audit = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('login_code.issue','login_code.use') AND entity_id = ?`).bind(m.userId).first<{ n: number }>();
    expect(audit!.n).toBe(2);
  });
  it('a rep cannot issue codes for another branch or for an admin; a member cannot issue at all', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const other = await makeUser('member', { branchId: B2 });
    const admin = await makeUser('high_committee', { branchId: B1 });
    const peer = await makeUser('branch_rep', { branchId: B1 });
    const member = await makeUser('member', { branchId: B1 });
    expect((await api(`/admin/users/${other.userId}/login-code`, { token: rep.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/users/${admin.userId}/login-code`, { token: rep.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/users/${peer.userId}/login-code`, { token: rep.token, body: {} })).status).toBe(403);
    expect((await api(`/admin/users/${member.userId}/login-code`, { token: member.token, body: {} })).status).toBe(403);
    const list = await api('/admin/login-codes/users', { token: rep.token });
    expect(list.json.every((u: { role: string }) => u.role === 'member' || u.role === 'head')).toBe(true);
    expect(list.json.some((u: { id: string }) => u.id === other.userId)).toBe(false);
    expect((await api(`/admin/users/${peer.userId}/login-code`, { token: admin.token, body: {} })).status).toBe(201);
  });
  it('a signed-in user makes a code for their new device; a pending user cannot', async () => {
    const m = await makeUser('member', { branchId: B1 });
    const r = await api('/me/login-code', { token: m.token, body: {} });
    expect(r.status).toBe(200);
    expect((await api('/auth/code/login', { body: { phone: m.phone, code: r.json.code } })).status).toBe(200);
    const p = await signIn();
    expect((await api('/me/login-code', { token: p.token, body: {} })).status).toBe(403);
  });
  it('a new code replaces the old one; expired codes fail', async () => {
    const m = await makeUser('member', { branchId: B1 });
    const c1 = (await api('/me/login-code', { token: m.token, body: {} })).json.code;
    const c2 = (await api('/me/login-code', { token: m.token, body: {} })).json.code;
    expect((await api('/auth/code/login', { body: { phone: m.phone, code: c1 } })).status).toBe(400);
    await env.DB.prepare(`UPDATE login_codes SET expires_at = '2000-01-01T00:00:00Z' WHERE user_id = ?`).bind(m.userId).run();
    expect((await api('/auth/code/login', { body: { phone: m.phone, code: c2 } })).status).toBe(400);
  });
  it('an unknown number gets the same error as a wrong code, and 5 failures lock the number', async () => {
    const unknown = await api('/auth/code/login', { body: { phone: '0599000077', code: 'ABCD-EFGH' } });
    expect(unknown.status).toBe(400); expect(unknown.json.fields.code).toBe('الرمز غير صحيح أو انتهت صلاحيته');
    const m = await makeUser('member', { branchId: B1 });
    for (let i = 0; i < 5; i++) expect((await api('/auth/code/login', { body: { phone: m.phone, code: 'ZZZZZZZZ' } })).status).toBe(400);
    const code = (await api('/me/login-code', { token: m.token, body: {} })).json.code;
    expect((await api('/auth/code/login', { body: { phone: m.phone, code } })).status).toBe(429);
  });
  it('blocking a user deletes their codes', async () => {
    const admin = await makeUser('high_committee', { branchId: B1 });
    const m = await makeUser('member', { branchId: B1 });
    const code = (await api('/me/login-code', { token: m.token, body: {} })).json.code;
    expect((await api(`/admin/users/${m.userId}`, { method: 'PATCH', token: admin.token, body: { status: 'blocked' } })).status).toBe(200);
    expect((await api('/auth/code/login', { body: { phone: m.phone, code } })).status).toBe(400);
  });
  it('approving a request whose number already has an active account is refused', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const owner = await makeUser('member', { branchId: B1 });
    // A pending account on the same number (created before the owner became active).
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
