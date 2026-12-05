import { Hono } from 'hono';
import { otpStartSchema, otpVerifySchema, refreshSchema, joinSchema, normalizePhone, pushTokenSchema } from '@abutair/shared';
import type { AppEnv } from '../env';
import { ApiError, body, parse, uid, nowIso } from '../lib/http';
import { first, run, all, audit, stmt } from '../lib/db';
import { issueTokens, rotateRefresh, authed, active } from '../lib/auth';
import { startOtp, checkOtp } from '../lib/otp';
import { sha256 } from '../lib/crypto';

export const FAMILY_CHANNEL_ID = 'family-channel';
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

async function rateLimit(c: { env: AppEnv['Bindings'] }, key: string) {
  if (!c.env.RATE_LIMITER) return;
  const { success } = await c.env.RATE_LIMITER.limit({ key });
  if (!success) throw new ApiError(429, 'rate_limited', 'محاولات كثيرة، انتظر دقيقة ثم حاول');
}
const phoneOrThrow = (raw: string) => {
  const p = normalizePhone(raw);
  if (!p) throw new ApiError(400, 'validation', 'رقم الجوال غير صالح', { phone: 'رقم الجوال غير صالح' });
  return p;
};

export const auth = new Hono<AppEnv>()
  .post('/auth/otp/start', async (c) => {
    const { phone: raw } = parse(otpStartSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await rateLimit(c, `otp-start:${phone}`);
    await rateLimit(c, `otp-ip:${c.req.header('cf-connecting-ip') ?? 'local'}`);
    const g = await first<{ locked_until: string | null }>(c.env, 'SELECT locked_until FROM otp_guard WHERE phone = ?', phone);
    if (g?.locked_until && g.locked_until > nowIso()) throw new ApiError(429, 'locked', 'تم إيقاف المحاولات مؤقتًا، حاول بعد ١٥ دقيقة');
    await startOtp(c.env, phone);
    return c.json({ ok: true });
  })
  .post('/auth/otp/verify', async (c) => {
    const { phone: raw, code } = parse(otpVerifySchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await rateLimit(c, `otp-verify:${phone}`);
    const g = await first<{ failures: number; locked_until: string | null }>(c.env, 'SELECT failures, locked_until FROM otp_guard WHERE phone = ?', phone);
    if (g?.locked_until && g.locked_until > nowIso()) throw new ApiError(429, 'locked', 'تم إيقاف المحاولات مؤقتًا، حاول بعد ١٥ دقيقة');
    if (!(await checkOtp(c.env, phone, code))) {
      const failures = (g?.failures ?? 0) + 1;
      const locked = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
      await run(c.env, `INSERT INTO otp_guard (phone, failures, locked_until) VALUES (?,?,?) ON CONFLICT(phone) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`, phone, locked ? 0 : failures, locked);
      throw new ApiError(400, 'validation', 'الرمز غير صحيح', { code: 'الرمز غير صحيح' });
    }
    await run(c.env, 'DELETE FROM otp_guard WHERE phone = ?', phone);
    let user = await first<{ id: string; status: string }>(c.env, 'SELECT id, status FROM users WHERE phone = ? AND deleted_at IS NULL', phone);
    if (!user) {
      const id = uid();
      await run(c.env, 'INSERT INTO users (id, phone) VALUES (?, ?)', id, phone);
      await audit(c.env, id, 'user.signup', 'user', id);
      user = { id, status: 'pending' };
    }
    if (user.status === 'blocked') throw new ApiError(403, 'blocked', 'هذا الحساب موقوف، تواصل مع اللجنة');
    return c.json({ tokens: await issueTokens(c.env, user.id), status: user.status });
  })
  .post('/auth/refresh', async (c) => {
    const { refreshToken } = parse(refreshSchema, await body(c.req.raw));
    return c.json({ tokens: await rotateRefresh(c.env, refreshToken) });
  })
  .post('/auth/logout', async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { refreshToken?: string };
    if (b.refreshToken) await run(c.env, 'UPDATE sessions SET revoked_at = ? WHERE refresh_hash = ?', nowIso(), await sha256(b.refreshToken));
    return c.json({ ok: true });
  })
  .get('/me', authed, async (c) => {
    const a = c.get('actor');
    const u = await first<Record<string, string | null>>(c.env,
      `SELECT u.id, u.phone, u.role, u.status, u.branch_id, u.person_id, hm.household_id, p.full_name, b.name AS branch_name,
        (SELECT full_name FROM join_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS requested_name,
        (SELECT status FROM join_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS join_status
       FROM users u LEFT JOIN persons p ON p.id = u.person_id LEFT JOIN household_members hm ON hm.person_id = u.person_id LEFT JOIN branches b ON b.id = u.branch_id WHERE u.id = ?`, a.userId);
    return c.json({ id: u!.id, phone: u!.phone, role: u!.role, status: u!.status, branchId: u!.branch_id, personId: u!.person_id, householdId: u!.household_id, fullName: u!.full_name ?? u!.requested_name, branchName: u!.branch_name, joinStatus: u!.join_status });
  })
  .post('/join', authed, async (c) => {
    const a = c.get('actor');
    if (c.get('userStatus') === 'active' && a.branchId) throw new ApiError(409, 'already_joined', 'أنت منضم بالفعل');
    const input = parse(joinSchema, await body(c.req.raw));
    await rateLimit(c, `join:${a.userId}`);
    let branchId = input.branchId ?? null;
    let viaInvite = false;
    if (input.inviteCode) {
      const inv = await first<{ id: string; branch_id: string; expires_at: string; max_uses: number; uses: number }>(c.env,
        'SELECT id, branch_id, expires_at, max_uses, uses FROM invite_codes WHERE code_hash = ?', await sha256(input.inviteCode.toUpperCase()));
      if (!inv || inv.expires_at < nowIso() || inv.uses >= inv.max_uses) throw new ApiError(400, 'validation', 'رمز الدعوة غير صالح أو منتهي', { inviteCode: 'رمز الدعوة غير صالح أو منتهي' });
      branchId = inv.branch_id; viaInvite = true;
      await run(c.env, 'UPDATE invite_codes SET uses = uses + 1 WHERE id = ?', inv.id);
    }
    if (!branchId || !(await first(c.env, 'SELECT id FROM branches WHERE id = ?', branchId))) throw new ApiError(400, 'validation', 'اختر الفرع', { branchId: 'اختر الفرع' });
    if (input.personId) {
      const taken = await first(c.env, 'SELECT id FROM users WHERE person_id = ? AND deleted_at IS NULL', input.personId);
      if (taken) throw new ApiError(409, 'person_taken', 'هذا الاسم مرتبط بحساب آخر، تواصل مع مندوب الفرع');
    }
    await run(c.env, `UPDATE join_requests SET status = 'rejected', decided_at = ? WHERE user_id = ? AND status = 'pending'`, nowIso(), a.userId);
    const reqId = uid();
    // Invite code activates the account in its branch right away; linking to a registry person still needs the rep.
    const reqStatus = viaInvite && !input.personId ? 'approved' : 'pending';
    const batch = [stmt(c.env, 'INSERT INTO join_requests (id, user_id, branch_id, person_id, full_name, status) VALUES (?,?,?,?,?,?)', reqId, a.userId, branchId, input.personId ?? null, input.fullName, reqStatus)];
    if (viaInvite) {
      batch.push(stmt(c.env, `UPDATE users SET status = 'active', branch_id = ? WHERE id = ?`, branchId, a.userId));
      batch.push(stmt(c.env, 'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', FAMILY_CHANNEL_ID, a.userId));
    }
    await c.env.DB.batch(batch);
    await audit(c.env, a.userId, viaInvite ? 'join.invite' : 'join.request', 'join_request', reqId, { branchId });
    return c.json({ status: viaInvite ? 'active' : 'pending', requestId: reqId });
  })
  .get('/join/branches', authed, async (c) => c.json(await all(c.env, 'SELECT id, name FROM branches ORDER BY name')))
  .get('/join/candidates', authed, async (c) => {
    // Lets a new user find themself in the registry by name within a branch. Returns names only, unclaimed people only.
    const branchId = c.req.query('branchId'); const q = (c.req.query('q') ?? '').trim();
    if (!branchId || q.length < 2) return c.json([]);
    return c.json(await all(c.env, `SELECT p.id, p.full_name AS fullName FROM persons p JOIN household_members hm ON hm.person_id = p.id JOIN households h ON h.id = hm.household_id
      WHERE h.branch_id = ? AND p.full_name LIKE ? AND p.vital_status = 'alive' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.person_id = p.id AND u.deleted_at IS NULL) LIMIT 20`, branchId, `%${q}%`));
  })
  .post('/push-tokens', authed, active, async (c) => {
    const { token, platform } = parse(pushTokenSchema, await body(c.req.raw));
    await run(c.env, 'INSERT INTO push_tokens (token, user_id, platform) VALUES (?,?,?) ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, updated_at = excluded.updated_at', token, c.get('actor').userId, platform);
    return c.json({ ok: true });
  })
  .delete('/me', authed, async (c) => {
    // Account deletion (App Store 5.1.1(v), Play): removes login, sessions, push tokens, chat messages, reactions and requests.
    // The registry person record stays: it belongs to the family census, not to the login (explained in the app).
    const id = c.get('actor').userId;
    await c.env.DB.batch([
      stmt(c.env, `UPDATE messages SET body = '', deleted_at = ? WHERE sender_id = ?`, nowIso(), id),
      stmt(c.env, 'DELETE FROM announcement_reactions WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM conversation_members WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM push_tokens WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM notifications WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM sessions WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM join_requests WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?', id, id),
      stmt(c.env, 'UPDATE messages SET sender_id = NULL WHERE sender_id = ?', id),
      stmt(c.env, 'DELETE FROM users WHERE id = ?', id),
    ]);
    await audit(c.env, null, 'user.deleted', 'user', id);
    return c.json({ ok: true });
  });
