import type { Tokens } from '@abutair/shared';
import { useSession } from './session';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) { super(message); }
  get offline() { return this.code === 'offline'; }
}

let refreshing: Promise<boolean> | null = null;
export async function refresh(): Promise<boolean> {
  const t = useSession.getState().tokens;
  if (!t) return false;
  refreshing ??= (async () => {
    try {
      const r = await fetch(`${API_URL}/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t.refreshToken }) });
      if (!r.ok) { if (r.status === 401) await useSession.getState().signOut(); return false; }
      const j = (await r.json()) as { tokens: Tokens };
      await useSession.getState().setTokens(j.tokens);
      return true;
    } catch { return false; } finally { refreshing = null; }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; raw?: boolean } = {}, retried = false): Promise<T> {
  const token = useSession.getState().tokens?.accessToken;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1${path}`, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'لا يوجد اتصال بالإنترنت');
  }
  if (res.status === 401 && token && !retried && path !== '/auth/refresh') {
    if (await refresh()) return api<T>(path, opts, true);
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string; fields?: Record<string, string> };
    throw new ApiError(res.status, j.error ?? 'error', j.message ?? 'حدث خطأ، حاول مرة أخرى', j.fields);
  }
  if (opts.raw) return (await res.text()) as T;
  return (await res.json()) as T;
}
export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : 'حدث خطأ غير متوقع');
export const fieldErrors = (e: unknown): Record<string, string> => (e instanceof ApiError && e.fields ? e.fields : {});
