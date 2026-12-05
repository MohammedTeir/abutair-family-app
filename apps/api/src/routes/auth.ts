import { Hono } from 'hono';
import { registerSchema, codeLoginSchema, refreshSchema, joinSchema, normalizePhone, pushTokenSchema, KBA_LABELS, KBA_MAX_QUESTIONS, kbaMatch, type KbaKey } from '@abutair/shared';
import type { AppEnv } from '../env';
import { ApiError, body, parse, uid, nowIso } from '../lib/http';
import { first, run, all, audit, stmt } from '../lib/db';
import { issueTokens, rotateRefresh, authed, active } from '../lib/auth';
import { issueLoginCode, formatLoginCode } from '../lib/login-code';
import { sha256 } from '../lib/crypto';

export const FAMILY_CHANNEL_ID = 'family-channel';
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const SELF_CODE_MINUTES = 15;
/** Join requests per registry person per day that still get a score; more are accepted unscored (no lockout of the real person). */
const KBA_DAILY = 3;

async function rateLimit(c: { env: AppEnv['Bindings'] }, key: string) {
  if (!c.env.RATE_LIMITER) return;
  const { success } = await c.env.RATE_LIMITER.limit({ key });
  if (!success) throw new ApiError(429, 'rate_limited', 'محاولات كثيرة، انتظر دقيقة ثم حاول');
}
/** Per-IP limit, only when Cloudflare gives the client IP (absent in local tests). */
async function ipLimit(c: { env: AppEnv['Bindings']; req: { header(n: string): string | undefined } }, scope: string) {
  const ip = c.req.header('cf-connecting-ip');
  if (!ip || !c.env.IP_LIMITER) return;
  const { success } = await c.env.IP_LIMITER.limit({ key: `${scope}:${ip}` });
  if (!success) throw new ApiError(429, 'rate_limited', 'محاولات كثيرة، انتظر دقيقة ثم حاول');
}
const phoneOrThrow = (raw: string) => {
  const p = normalizePhone(raw);
  if (!p) throw new ApiError(400, 'validation', 'رقم الجوال غير صالح', { phone: 'رقم الجوال غير صالح' });
  return p;
};

/** What the registry knows about a person, per question. Up to KBA_MAX_QUESTIONS, in a fixed order. Never sent to the client. */
async function kbaFacts(env: AppEnv['Bindings'], personId: string): Promise<Partial<Record<KbaKey, string[]>>> {
  const p = await first<{ birth_date: string | null; mother: string | null; kids: number }>(env,
    `SELECT p.birth_date, m.full_name AS mother, (SELECT COUNT(*) FROM persons k WHERE (k.father_id = p.id OR k.mother_id = p.id) AND k.vital_status = 'alive') AS kids
     FROM persons p LEFT JOIN persons m ON m.id = p.mother_id WHERE p.id = ?`, personId);
  if (!p) return {};
  const spouses = await all<{ full_name: string }>(env, `SELECT s.full_name FROM marriages mr JOIN persons s ON s.id = CASE WHEN mr.husband_id = ? THEN mr.wife_id ELSE mr.husband_id END
     WHERE mr.husband_id = ? OR mr.wife_id = ?`, personId, personId, personId);
  const facts: Partial<Record<KbaKey, string[]>> = {};
  if (p.birth_date) facts.birthYear = [p.birth_date.slice(0, 4)];
  if (p.mother) facts.motherName = [p.mother];
  if (spouses.length) facts.spouseName = spouses.map((x) => x.full_name);
  if (p.kids > 0) facts.childrenCount = [String(p.kids)];
  return Object.fromEntries(Object.entries(facts).slice(0, KBA_MAX_QUESTIONS));
}
const unclaimedAlive = (env: AppEnv['Bindings'], personId: string) => first(env,
  `SELECT p.id FROM persons p WHERE p.id = ? AND p.vital_status = 'alive' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.person_id = p.id AND u.deleted_at IS NULL)`, personId);

export const auth = new Hono<AppEnv>()
  .post('/auth/register', async (c) => {
    // No SMS (DESIGN D41). Creates a pending account that can see nothing; the branch rep calls the number before approving.
    const { phone: raw } = parse(registerSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await ipLimit(c, 'register');
    await rateLimit(c, `register:${phone}`);
    const existing = await all<{ status: string }>(c.env, `SELECT status FROM users WHERE phone = ? AND deleted_at IS NULL AND status IN ('active','blocked')`, phone);
    if (existing.some((u) => u.status === 'blocked')) throw new ApiError(403, 'blocked', 'هذا الرقم موقوف، تواصل مع اللجنة');
    if (existing.length) throw new ApiError(409, 'phone_registered', 'هذا الرقم له حساب فعّال. ادخل برمز دخول من جهازك القديم أو من مندوب فرعك');
    const id = uid();
    await run(c.env, 'INSERT INTO users (id, phone) VALUES (?, ?)', id, phone);
    await audit(c.env, id, 'user.signup', 'user', id);
    return c.json({ tokens: await issueTokens(c.env, id), status: 'pending' });
  })
  .post('/auth/code/login', async (c) => {
    // Active account on a new device: one-time code from the rep or from the user's own signed-in device (DESIGN D41).
    const { phone: raw, code } = parse(codeLoginSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await rateLimit(c, `code-login:${phone}`);
    await ipLimit(c, 'code-login');
    const g = await first<{ failures: number; locked_until: string | null }>(c.env, 'SELECT failures, locked_until FROM otp_guard WHERE phone = ?', phone);
    if (g?.locked_until && g.locked_until > nowIso()) throw new ApiError(429, 'locked', 'تم إيقاف المحاولات مؤقتًا، حاول بعد ١٥ دقيقة');
    const user = await first<{ id: string }>(c.env, `SELECT id FROM users WHERE phone = ? AND status = 'active' AND deleted_at IS NULL`, phone);
    const devOk = !!user && c.env.APP_ENV !== 'production' && !!c.env.DEV_LOGIN_CODE && code === c.env.DEV_LOGIN_CODE;
    const row = user && !devOk ? await first<{ id: string }>(c.env, 'SELECT id FROM login_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL AND expires_at > ?', user.id, await sha256(code), nowIso()) : null;
    if (!user || (!devOk && !row)) {
      // Same answer whether or not the number has an account, so the endpoint does not reveal who is registered.
      const failures = (g?.failures ?? 0) + 1;
      const locked = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
      await run(c.env, `INSERT INTO otp_guard (phone, failures, locked_until) VALUES (?,?,?) ON CONFLICT(phone) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`, phone, locked ? 0 : failures, locked);
      throw new ApiError(400, 'validation', 'الرمز غير صحيح أو انتهت صلاحيته', { code: 'الرمز غير صحيح أو انتهت صلاحيته' });
    }
    // Single use: the UPDATE only succeeds once even if two requests race.
    if (row) {
      const used = await c.env.DB.prepare('UPDATE login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(nowIso(), row.id).run();
      if (!used.meta.changes) throw new ApiError(400, 'validation', 'الرمز غير صحيح أو انتهت صلاحيته', { code: 'الرمز غير صحيح أو انتهت صلاحيته' });
    }
    await run(c.env, 'DELETE FROM otp_guard WHERE phone = ?', phone);
    await audit(c.env, user.id, 'login_code.use', 'user', user.id);
    return c.json({ tokens: await issueTokens(c.env, user.id), status: 'active' });
  })
  .post('/me/login-code', authed, active, async (c) => {
    // "Move to a new phone": a signed-in user makes a short-lived code for their other device. No rep needed.
    const a = c.get('actor');
    await rateLimit(c, `self-code:${a.userId}`);
    const r = await issueLoginCode(c.env, a.userId, a.userId, SELF_CODE_MINUTES);
    await audit(c.env, a.userId, 'login_code.self', 'user', a.userId);
    return c.json({ code: formatLoginCode(r.code), expiresAt: r.expiresAt });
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
    if (input.inviteCode && (await first(c.env, `SELECT 1 FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) AND id <> ? AND status = 'active' AND deleted_at IS NULL`, a.userId, a.userId))) {
      throw new ApiError(409, 'phone_registered', 'هذا الرقم له حساب فعّال آخر، تواصل مع مندوب الفرع');
    }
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
    let kbaScore: number | null = null; let kbaTotal: number | null = null;
    if (input.personId && input.answers) {
      const since = new Date(Date.now() - 86400_000).toISOString();
      const recent = await first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM join_requests WHERE person_id = ? AND kba_total IS NOT NULL AND created_at > ?', input.personId, since);
      if ((recent?.n ?? 0) < KBA_DAILY) {
        const facts = await kbaFacts(c.env, input.personId);
        const keys = Object.keys(facts) as KbaKey[];
        if (keys.length) { kbaTotal = keys.length; kbaScore = keys.filter((k) => kbaMatch(k, facts[k]!, input.answers![k])).length; }
      }
    }
    await run(c.env, `UPDATE join_requests SET status = 'rejected', decided_at = ? WHERE user_id = ? AND status = 'pending'`, nowIso(), a.userId);
    const reqId = uid();
    // Invite code activates the account in its branch right away; linking to a registry person still needs the rep.
    const reqStatus = viaInvite && !input.personId ? 'approved' : 'pending';
    const batch = [stmt(c.env, 'INSERT INTO join_requests (id, user_id, branch_id, person_id, full_name, status, kba_score, kba_total) VALUES (?,?,?,?,?,?,?,?)', reqId, a.userId, branchId, input.personId ?? null, input.fullName, reqStatus, kbaScore, kbaTotal)];
    if (viaInvite) {
      batch.push(stmt(c.env, `UPDATE users SET status = 'active', branch_id = ? WHERE id = ?`, branchId, a.userId));
      batch.push(stmt(c.env, 'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', FAMILY_CHANNEL_ID, a.userId));
    }
    await c.env.DB.batch(batch);
    await audit(c.env, a.userId, viaInvite ? 'join.invite' : 'join.request', 'join_request', reqId, { branchId });
    return c.json({ status: viaInvite ? 'active' : 'pending', requestId: reqId });
  })
  .get('/join/questions', authed, async (c) => {
    // Which questions to ask for a chosen registry person: keys and labels only, never the answers.
    const personId = c.req.query('personId') ?? '';
    await rateLimit(c, `kba-q:${c.get('actor').userId}`);
    if (!personId || !(await unclaimedAlive(c.env, personId))) return c.json({ questions: [] });
    const keys = Object.keys(await kbaFacts(c.env, personId)) as KbaKey[];
    return c.json({ questions: keys.map((key) => ({ key, label: KBA_LABELS[key] })) });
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
      stmt(c.env, 'DELETE FROM login_codes WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM join_requests WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?', id, id),
      stmt(c.env, 'UPDATE messages SET sender_id = NULL WHERE sender_id = ?', id),
      stmt(c.env, 'DELETE FROM users WHERE id = ?', id),
    ]);
    await audit(c.env, null, 'user.deleted', 'user', id);
    return c.json({ ok: true });
  });
