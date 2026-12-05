import { Hono } from 'hono';
import {
  ageOn,
  registerSchema, questionLoginSchema, refreshSchema, joinSchema, normalizePhone, pushTokenSchema, KBA_LABELS, KBA_MAX_QUESTIONS, kbaMatch, type KbaKey,
  questionStartSchema, LOGIN_QUESTION_KEYS, LOGIN_QUESTION_LABELS, parseLooseDate, last4Digits, type LoginQuestionKey, type Role,
} from '@abutair/shared';
import type { AppEnv } from '../env';
import { ApiError, body, parse, uid, nowIso, today } from '../lib/http';
import { first, run, all, audit, stmt } from '../lib/db';
import { issueTokens, rotateRefresh, authed, active } from '../lib/auth';
import { sha256, decryptField } from '../lib/crypto';
import { notifyUsers } from '../lib/notify';
import { mediaIdsWhere, removeMedia } from '../lib/media';

export const FAMILY_CHANNEL_ID = 'family-channel';
/** Question login (D42): 3 wrong submissions lock the number for 24 hours (a rep's "allow new device" still works). */
const Q_MAX_FAILURES = 3;
const Q_LOCK_HOURS = 24;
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

/** Active member or head with a registry person: the only accounts that may log in by a question (admins never). */
const eligibleUser = (env: AppEnv['Bindings'], phone: string) => first<{ id: string; role: Role; person_id: string | null; login_question: string | null }>(env,
  `SELECT id, role, person_id, login_question FROM users WHERE phone = ? AND status = 'active' AND deleted_at IS NULL AND role IN ('member','head') AND person_id IS NOT NULL`, phone);
/** Same question every time for a number that cannot log in by questions, so the screen gives nothing away. */
async function decoyKey(phone: string): Promise<LoginQuestionKey> {
  return LOGIN_QUESTION_KEYS[parseInt((await sha256('decoy:' + phone)).replace(/[^0-9a-f]/gi, '').slice(0, 6) || '0', 16) % LOGIN_QUESTION_KEYS.length]!;
}
/** Facts on record for the login questions (D43). Never sent to the client. */
async function loginFacts(env: AppEnv['Bindings'], personId: string): Promise<Partial<Record<LoginQuestionKey, string[]>>> {
  const p = await first<{ birth_date: string | null; mother: string | null; national_id_enc: string | null }>(env,
    'SELECT p.birth_date, m.full_name AS mother, p.national_id_enc FROM persons p LEFT JOIN persons m ON m.id = p.mother_id WHERE p.id = ?', personId);
  if (!p) return {};
  const spouses = await all<{ full_name: string }>(env, `SELECT s.full_name FROM marriages mr JOIN persons s ON s.id = CASE WHEN mr.husband_id = ? THEN mr.wife_id ELSE mr.husband_id END
     WHERE mr.husband_id = ? OR mr.wife_id = ?`, personId, personId, personId);
  const facts: Partial<Record<LoginQuestionKey, string[]>> = {};
  if (p.national_id_enc) {
    const id = last4Digits(await decryptField(p.national_id_enc, env.ID_ENC_KEY).catch(() => ''));
    if (id.length === 4) facts.nationalIdLast4 = [id];
  }
  if (p.birth_date && /^\d{4}-\d{2}-\d{2}$/.test(p.birth_date)) facts.birthDate = [p.birth_date];
  if (p.mother) facts.motherName = [p.mother];
  if (spouses.length) facts.spouseName = spouses.map((x) => x.full_name);
  return facts;
}
function loginAnswerOk(key: LoginQuestionKey, expected: string[], answer: string | undefined): boolean {
  if (!answer?.trim()) return false;
  if (key === 'nationalIdLast4') return expected.includes(last4Digits(answer));
  if (key === 'birthDate') return expected.includes(parseLooseDate(answer) ?? '');
  return kbaMatch(key === 'motherName' ? 'motherName' : 'spouseName', expected, answer);
}
/** Every sign-in on a new device is audited and tells the account in its inbox (and by a generic push to its other devices). */
async function signInNotice(c: { env: AppEnv["Bindings"]; executionCtx: { waitUntil(p: Promise<unknown>): void } }, userId: string, action: string) {
  await audit(c.env, userId, action, 'user', userId);
  await notifyUsers(c.env, (p) => c.executionCtx.waitUntil(p), { sql: 'SELECT ? AS id', params: [userId] },
    { title: 'دخول من جهاز جديد', body: 'دخل أحدهم إلى حسابك من جهاز جديد. إن لم تكن أنت فاتصل بمندوب فرعك فورًا ليوقف الدخول على كل الأجهزة.', kind: 'security', refId: null });
}

export const auth = new Hono<AppEnv>()
  .post('/auth/register', async (c) => {
    // No SMS (DESIGN D41). A new number creates a pending account that can see nothing; the branch rep calls it before approving.
    // A number with an active account answers 409 phone_registered (the app then shows the login questions, D42),
    // unless a rep allowed a new device for it a moment ago: then this sign-in gets in once, without questions.
    const { phone: raw } = parse(registerSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await ipLimit(c, 'register');
    await rateLimit(c, `register:${phone}`);
    const existing = await all<{ id: string; status: string }>(c.env, `SELECT id, status FROM users WHERE phone = ? AND deleted_at IS NULL AND status IN ('active','blocked')`, phone);
    if (existing.some((u) => u.status === 'blocked')) throw new ApiError(403, 'blocked', 'هذا الرقم موقوف، تواصل مع اللجنة');
    const act = existing[0];
    if (act) {
      const grant = await first<{ id: string }>(c.env, 'SELECT id FROM device_grants WHERE user_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1', act.id, nowIso());
      const used = grant ? await c.env.DB.prepare('UPDATE device_grants SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(nowIso(), grant.id).run() : null;
      if (!used?.meta.changes) throw new ApiError(409, 'phone_registered', 'هذا الرقم له حساب. أجب عن الأسئلة لتدخل من هذا الجهاز');
      await run(c.env, 'DELETE FROM otp_guard WHERE phone = ?', phone);
      await signInNotice(c, act.id, 'device_grant.use');
      return c.json({ tokens: await issueTokens(c.env, act.id), status: 'active' });
    }
    const id = uid();
    await run(c.env, 'INSERT INTO users (id, phone) VALUES (?, ?)', id, phone);
    await audit(c.env, id, 'user.signup', 'user', id);
    return c.json({ tokens: await issueTokens(c.env, id), status: 'pending' });
  })
  .post('/auth/questions/next', async (c) => {
    // Which single question this number must answer (D43). Drawn once per account from the facts on record and kept until
    // a successful login, so reloading never swaps it. Ineligible or unknown numbers get a stable decoy derived from the phone.
    const { phone: raw } = parse(questionStartSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await rateLimit(c, `q-next:${phone}`);
    await ipLimit(c, 'q-next');
    const user = await eligibleUser(c.env, phone);
    let key: LoginQuestionKey;
    if (!user) key = await decoyKey(phone);
    else {
      const facts = Object.keys(await loginFacts(c.env, user.person_id!)) as LoginQuestionKey[];
      if (!facts.length) key = await decoyKey(phone);
      else if (user.login_question && facts.includes(user.login_question as LoginQuestionKey)) key = user.login_question as LoginQuestionKey;
      else {
        key = facts[crypto.getRandomValues(new Uint32Array(1))[0]! % facts.length]!;
        await run(c.env, 'UPDATE users SET login_question = ? WHERE id = ?', key, user.id);
      }
    }
    return c.json({ key, label: LOGIN_QUESTION_LABELS[key] });
  })
  .post('/auth/questions/login', async (c) => {
    // New device for an active account by ONE registry question (D43, owner decision). Only the stored question is scored;
    // members and heads only; one generic answer for every failure; 3 failures lock the number for 24 hours.
    const { phone: raw, answer } = parse(questionLoginSchema, await body(c.req.raw));
    const phone = phoneOrThrow(raw);
    await rateLimit(c, `q-login:${phone}`);
    await ipLimit(c, 'q-login');
    const g = await first<{ failures: number; locked_until: string | null }>(c.env, 'SELECT failures, locked_until FROM otp_guard WHERE phone = ?', phone);
    if (g?.locked_until && g.locked_until > nowIso()) throw new ApiError(429, 'locked', 'أُوقف الدخول بالأسئلة لهذا الرقم مؤقتًا. اطلب من مندوب فرعك السماح بجهاز جديد');
    const user = await eligibleUser(c.env, phone);
    let ok = false;
    if (user?.login_question) {
      const key = user.login_question as LoginQuestionKey;
      const expected = (await loginFacts(c.env, user.person_id!))[key];
      ok = !!expected && loginAnswerOk(key, expected, answer);
    }
    if (!ok) {
      const failures = (g?.failures ?? 0) + 1;
      const locked = failures >= Q_MAX_FAILURES ? new Date(Date.now() + Q_LOCK_HOURS * 3600_000).toISOString() : null;
      await run(c.env, `INSERT INTO otp_guard (phone, failures, locked_until) VALUES (?,?,?) ON CONFLICT(phone) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`, phone, locked ? 0 : failures, locked);
      const known = await first<{ id: string }>(c.env, `SELECT id FROM users WHERE phone = ? AND status = 'active' AND deleted_at IS NULL`, phone);
      if (known) await audit(c.env, null, 'question_login.fail', 'user', known.id);
      throw new ApiError(400, 'not_verified', 'الإجابة غير صحيحة. راجعها، أو اطلب من مندوب فرعك السماح بجهاز جديد');
    }
    await c.env.DB.batch([
      stmt(c.env, 'DELETE FROM otp_guard WHERE phone = ?', phone),
      stmt(c.env, 'UPDATE users SET login_question = NULL WHERE id = ?', user!.id), // next login draws a new question
    ]);
    await signInNotice(c, user!.id, 'question_login.use');
    return c.json({ tokens: await issueTokens(c.env, user!.id), status: 'active' });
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
      `SELECT u.id, u.phone, u.role, u.status, u.branch_id, u.person_id, hm.household_id, p.full_name, b.name AS branch_name, p.photo_id, p.gender, p.vital_status, p.birth_date,
        (SELECT full_name FROM join_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS requested_name,
        (SELECT status FROM join_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS join_status
       FROM users u LEFT JOIN persons p ON p.id = u.person_id LEFT JOIN household_members hm ON hm.person_id = u.person_id LEFT JOIN branches b ON b.id = u.branch_id WHERE u.id = ?`, a.userId);
    return c.json({ id: u!.id, phone: u!.phone, role: u!.role, status: u!.status, branchId: u!.branch_id, personId: u!.person_id, householdId: u!.household_id, fullName: u!.full_name ?? u!.requested_name, branchName: u!.branch_name, joinStatus: u!.join_status,
      // D46: photos exist once the owner enabled R2; only an adult man with a registry record may add his own.
      photos: !!c.env.MEDIA, photoId: u!.photo_id ?? null,
      canHavePhoto: u!.gender === 'm' && u!.vital_status === 'alive' && (!u!.birth_date || ageOn(u!.birth_date, today()) >= 18) });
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
    if (!branchId || !(await first(c.env, 'SELECT id FROM branches WHERE id = ? AND is_holding = 0', branchId))) throw new ApiError(400, 'validation', 'اختر الفرع', { branchId: 'اختر الفرع' });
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
  .get('/join/branches', authed, async (c) => c.json(await all(c.env, 'SELECT id, name FROM branches WHERE is_holding = 0 ORDER BY name')))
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
    const id = c.get('actor').userId; const personId = c.get('actor').personId;
    // D46: their own photo and the photos they sent in chats go too (announcement images stay with the announcement).
    const photos = await mediaIdsWhere(c.env, `uploader_id = ? AND kind IN ('chat','avatar','aid_doc')`, id);
    await c.env.DB.batch([
      stmt(c.env, `UPDATE messages SET body = '', media_id = NULL, deleted_at = ? WHERE sender_id = ?`, nowIso(), id),
      stmt(c.env, `UPDATE persons SET photo_id = NULL WHERE id = ? AND photo_id IN (SELECT id FROM media WHERE kind = 'avatar')`, personId),
      stmt(c.env, 'DELETE FROM announcement_reactions WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM conversation_members WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM push_tokens WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM notifications WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM sessions WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM device_grants WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM join_requests WHERE user_id = ?', id),
      stmt(c.env, 'DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?', id, id),
      stmt(c.env, 'UPDATE messages SET sender_id = NULL WHERE sender_id = ?', id),
      stmt(c.env, 'DELETE FROM users WHERE id = ?', id),
    ]);
    await removeMedia(c.env, photos);
    await audit(c.env, null, 'user.deleted', 'user', id);
    return c.json({ ok: true });
  });
