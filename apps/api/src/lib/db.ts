import type { Env } from '../env';
export async function all<T>(env: Env, sql: string, ...params: unknown[]): Promise<T[]> {
  return (await env.DB.prepare(sql).bind(...params).all<T>()).results;
}
export async function first<T>(env: Env, sql: string, ...params: unknown[]): Promise<T | null> {
  return env.DB.prepare(sql).bind(...params).first<T>();
}
export async function run(env: Env, sql: string, ...params: unknown[]) {
  return env.DB.prepare(sql).bind(...params).run();
}
export const stmt = (env: Env, sql: string, ...params: unknown[]) => env.DB.prepare(sql).bind(...params);
export async function audit(env: Env, actorId: string | null, action: string, entity: string, entityId: string | null, meta?: unknown) {
  await run(env, 'INSERT INTO audit_log (id, actor_id, action, entity, entity_id, meta) VALUES (?,?,?,?,?,?)', crypto.randomUUID(), actorId, action, entity, entityId, meta ? JSON.stringify(meta) : null);
}
export const auditStmt = (env: Env, actorId: string | null, action: string, entity: string, entityId: string | null, meta?: unknown) =>
  stmt(env, 'INSERT INTO audit_log (id, actor_id, action, entity, entity_id, meta) VALUES (?,?,?,?,?,?)', crypto.randomUUID(), actorId, action, entity, entityId, meta ? JSON.stringify(meta) : null);
