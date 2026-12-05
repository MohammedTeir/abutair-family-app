import type { Env } from '../env';
import { ApiError } from './http';

/** OTP via Twilio Verify. In non-production, OTP_DEV_CODE short-circuits (never in production: see assertSafeConfig). */
export async function startOtp(env: Env, phone: string): Promise<void> {
  if (env.APP_ENV !== 'production' && env.OTP_DEV_CODE) return;
  const r = await twilio(env, 'Verifications', { To: phone, Channel: 'sms' });
  if (!r.ok) throw new ApiError(502, 'otp_send_failed', 'تعذّر إرسال الرمز، حاول بعد قليل');
}
export async function checkOtp(env: Env, phone: string, code: string): Promise<boolean> {
  if (env.APP_ENV !== 'production' && env.OTP_DEV_CODE) return code === env.OTP_DEV_CODE;
  const r = await twilio(env, 'VerificationCheck', { To: phone, Code: code });
  if (!r.ok) return false;
  const j = (await r.json()) as { status?: string };
  return j.status === 'approved';
}
async function twilio(env: Env, path: string, form: Record<string, string>) {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_VERIFY_SID) throw new ApiError(500, 'otp_not_configured', 'خدمة الرموز غير مهيأة');
  return fetch(`https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SID}/${path}`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
}
export function assertSafeConfig(env: Env) {
  if (env.APP_ENV === 'production' && env.OTP_DEV_CODE) throw new Error('OTP_DEV_CODE must not be set in production');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET missing or too short');
  if (!env.ID_ENC_KEY) throw new Error('ID_ENC_KEY missing');
}
