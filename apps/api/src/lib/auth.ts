import { sign, verify } from 'hono/jwt';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env } from '../env';
import type { Role } from '@abutair/shared';
import { ApiError } from './http';
import { first, run } from './db';
import { randomToken, sha256 } from './crypto';

export const ACCESS_TTL = 15 * 60;
/** Long, sliding sessions: re-login needs a code from the rep or another device (DESIGN D41), so it should be rare. Rotation + reuse detection stay. */
export const REFRESH_TTL_DAYS = 180;

export async function issueTokens(env: Env, userId: string) {
  const nowS = Math.floor(Date.now() / 1000);
  const accessToken = await sign({ sub: userId, iat: nowS, exp: nowS + ACCESS_TTL }, env.JWT_SECRET, 'HS256');
  const refreshToken = randomToken(32);
  const expires = new Date(Date.now() + REFRESH_TTL_DAYS * 86400_000).toISOString();
  await run(env, 'INSERT INTO sessions (id, user_id, refresh_hash, expires_at) VALUES (?,?,?,?)', crypto.randomUUID(), userId, await sha256(refreshToken), expires);
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL };
}

export async function rotateRefresh(env: Env, refreshToken: string) {
  const hash = await sha256(refreshToken);
  const s = await first<{ id: string; user_id: string; expires_at: string; revoked_at: string | null }>(env, 'SELECT id, user_id, expires_at, revoked_at FROM sessions WHERE refresh_hash = ?', hash);
  if (!s || s.revoked_at || s.expires_at < new Date().toISOString()) {
    // Reuse of a revoked token = possible theft: revoke every session of that user.
    if (s?.revoked_at) await run(env, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', new Date().toISOString(), s.user_id);
    throw new ApiError(401, 'invalid_refresh', 'انتهت الجلسة، سجّل الدخول من جديد');
  }
  const u = await first<{ status: string }>(env, 'SELECT status FROM users WHERE id = ? AND deleted_at IS NULL', s.user_id);
  if (!u || u.status === 'blocked') throw new ApiError(401, 'invalid_refresh', 'انتهت الجلسة، سجّل الدخول من جديد');
  await run(env, 'UPDATE sessions SET revoked_at = ? WHERE id = ?', new Date().toISOString(), s.id);
  return issueTokens(env, s.user_id);
}

export async function actorFromToken(env: Env, token: string) {
  let sub: string;
  try { sub = (await verify(token, env.JWT_SECRET, 'HS256')).sub as string; } catch { throw new ApiError(401, 'unauthenticated', 'سجّل الدخول من جديد'); }
  // Load fresh from DB on each request: role changes and blocks apply immediately.
  const u = await first<{ id: string; role: Role; branch_id: string | null; person_id: string | null; status: 'pending' | 'active' | 'blocked'; household_id: string | null }>(env,
    `SELECT u.id, u.role, u.branch_id, u.person_id, u.status, hm.household_id FROM users u LEFT JOIN household_members hm ON hm.person_id = u.person_id WHERE u.id = ? AND u.deleted_at IS NULL`, sub);
  if (!u || u.status === 'blocked') throw new ApiError(401, 'unauthenticated', 'سجّل الدخول من جديد');
  return { actor: { userId: u.id, role: u.role, branchId: u.branch_id, personId: u.person_id, householdId: u.household_id }, status: u.status };
}

export const authed: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header('authorization');
  if (!h?.startsWith('Bearer ')) throw new ApiError(401, 'unauthenticated', 'سجّل الدخول');
  const { actor, status } = await actorFromToken(c.env, h.slice(7));
  c.set('actor', actor); c.set('userStatus', status);
  await next();
};
export const active: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('userStatus') !== 'active') throw new ApiError(403, 'pending', 'حسابك بانتظار موافقة المندوب');
  await next();
};
export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!roles.includes(c.get('actor').role)) throw new ApiError(403, 'forbidden', 'ليس لديك صلاحية لهذا الإجراء');
    await next();
  };
}
