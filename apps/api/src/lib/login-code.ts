import { LOGIN_CODE_ALPHABET } from '@abutair/shared';
import type { Env } from '../env';
import { sha256 } from './crypto';
import { uid } from './http';

/** 8 characters from a 31-letter alphabet (~40 bits), uniform via rejection sampling. Paired with a lockout after 5 failures. */
export function newLoginCode(): string {
  const n = LOGIN_CODE_ALPHABET.length; const limit = 256 - (256 % n);
  let out = '';
  while (out.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < limit && out.length < 8) out += LOGIN_CODE_ALPHABET[b % n];
    }
  }
  return out;
}
/** Issues a code for a user, replacing any unused one. Returns the plain code, which is shown once and never stored. */
export async function issueLoginCode(env: Env, userId: string, createdBy: string, minutes: number) {
  const code = newLoginCode();
  const expiresAt = new Date(Date.now() + minutes * 60_000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_codes WHERE user_id = ? AND used_at IS NULL').bind(userId),
    env.DB.prepare('INSERT INTO login_codes (id, user_id, code_hash, created_by, expires_at) VALUES (?,?,?,?,?)').bind(uid(), userId, await sha256(code), createdBy, expiresAt),
  ]);
  return { code, expiresAt };
}
export const formatLoginCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
