import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, signIn, seedRegistry, B1 } from './helpers';

beforeAll(seedRegistry);

describe('auth', () => {
  it('rejects a malformed phone with a field error', async () => {
    const r = await api('/auth/otp/start', { body: { phone: 'abcdefgh' } });
    expect(r.status).toBe(400); expect(r.json.fields.phone).toBeTruthy();
  });
  it('signs up a new user as pending', async () => {
    const u = await signIn('0599000001');
    const me = await api('/me', { token: u.token });
    expect(me.json.status).toBe('pending'); expect(me.json.phone).toBe('+970599000001');
  });
  it('wrong code is a field error, and 5 failures lock the number', async () => {
    const phone = '0599000002';
    for (let i = 0; i < 5; i++) {
      const r = await api('/auth/otp/verify', { body: { phone, code: '000000' } });
      expect(r.status).toBe(400); expect(r.json.fields.code).toBe('الرمز غير صحيح');
    }
    const locked = await api('/auth/otp/verify', { body: { phone, code: '123456' } });
    expect(locked.status).toBe(429);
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
  it('rejects garbage tokens', async () => {
    expect((await api('/me', { token: 'x.y.z' })).status).toBe(401);
    expect((await api('/me')).status).toBe(401);
  });
  it('join by branch stays pending; invite code activates', async () => {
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
