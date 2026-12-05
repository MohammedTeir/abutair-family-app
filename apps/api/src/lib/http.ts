import type { z } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) { super(message); }
}
export const notFound = (what = 'غير موجود') => new ApiError(404, 'not_found', what);
export const forbidden = () => new ApiError(403, 'forbidden', 'ليس لديك صلاحية لهذا الإجراء');

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  throw new ApiError(400, 'validation', 'تحقق من الحقول المظللة', fields);
}
export async function body(req: Request): Promise<unknown> {
  try { return await req.json(); } catch { throw new ApiError(400, 'bad_json', 'طلب غير صالح'); }
}
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Gaza' }).format(new Date());
export const nowIso = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
