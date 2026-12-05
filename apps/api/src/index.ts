import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './env';
import { ApiError } from './lib/http';
import { assertSafeConfig } from './lib/config';
import { auth } from './routes/auth';
import { registry } from './routes/registry';
import { social } from './routes/social';
import { admin } from './routes/admin';
import { family } from './routes/family';
import { aid, aidAdmin, purgeOldAidDocs } from './routes/aid';
import { purgeAgedOrphanFiles } from './lib/orphan-file';
import { media } from './routes/media';
export { ChatRoom } from './routes/social';

const app = new Hono<AppEnv>();
app.use('*', secureHeaders());
app.use('*', cors({ origin: (o) => o, allowHeaders: ['authorization', 'content-type'], allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use('*', async (c, next) => {
  assertSafeConfig(c.env);
  // TLS only in production (Cloudflare terminates TLS; refuse plain-HTTP origins).
  if (c.env.APP_ENV === 'production' && new URL(c.req.url).protocol !== 'https:') throw new ApiError(400, 'tls_required', 'HTTPS مطلوب');
  await next();
});
app.get('/health', (c) => c.json({ ok: true }));
app.route('/v1', auth);
app.route('/v1/admin', admin);
app.route('/v1/admin', aidAdmin);
app.route('/v1', social);
app.route('/v1', media);
app.route('/v1', family);
app.route('/v1', aid);
app.route('/v1', registry);
app.notFound((c) => c.json({ error: 'not_found', message: 'غير موجود' }, 404));
app.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.code, message: err.message, fields: err.fields }, err.status as 400);
  console.error('unhandled', err instanceof Error ? err.message : 'unknown'); // no request bodies or personal data in logs
  return c.json({ error: 'internal', message: 'حدث خطأ غير متوقع، حاول مرة أخرى' }, 500);
});
// Daily job (wrangler triggers.crons): D46 retention of aid documents.
export default {
  fetch: app.fetch,
  async scheduled(_e: ScheduledController, env: AppEnv['Bindings'], ctx: ExecutionContext) {
    ctx.waitUntil(purgeOldAidDocs(env).then(() => undefined, () => undefined));
    ctx.waitUntil(purgeAgedOrphanFiles(env).then(() => undefined, () => undefined));
  },
} satisfies ExportedHandler<AppEnv['Bindings']>;
