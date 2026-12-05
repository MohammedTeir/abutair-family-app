import { Hono } from 'hono';
import { DurableObject } from 'cloudflare:workers';
import { announcementSchema, reactSchema, canPostAnnouncement, conversationCreateSchema, messageSchema, reportSchema, blockSchema } from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, parse, uid, nowIso } from '../lib/http';
import { all, first, run, audit, stmt } from '../lib/db';
import { putMedia, removeMedia } from '../lib/media';
import { authed, active, actorFromToken } from '../lib/auth';
import { pushToUsers } from '../lib/push';
import { FAMILY_CHANNEL_ID } from './auth';

const KIND_LABEL: Record<string, string> = { death: 'وفاة', wedding: 'فرح', meeting: 'اجتماع', alert: 'تنبيه', general: 'إعلان', birth: 'مولود', engagement: 'خطوبة', graduation: 'تخرّج وتفوّق' };
const seesAll = (role: string) => role === 'high_committee' || role === 'orphans_committee';

/** One Durable Object per conversation: fans new messages out to connected sockets (hibernation API). */
export class ChatRoom extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/broadcast' && req.method === 'POST') {
      const msg = await req.text();
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* closed */ } }
      return new Response('ok');
    }
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [req.headers.get('x-user-id') ?? '']);
    return new Response(null, { status: 101, webSocket: pair[0], headers: { 'sec-websocket-protocol': 'bearer' } });
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) { if (msg === 'ping') ws.send('pong'); }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'closing'); } catch { /* already closed */ } }
}

export async function isMember(env: Env, conversationId: string, userId: string) {
  if (conversationId === FAMILY_CHANNEL_ID) return true; // every active user
  return !!(await first(env, 'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?', conversationId, userId));
}
async function displayName(env: Env, userId: string) {
  const r = await first<{ n: string | null }>(env, `SELECT COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = u.id ORDER BY created_at DESC LIMIT 1)) AS n FROM users u LEFT JOIN persons p ON p.id = u.person_id WHERE u.id = ?`, userId);
  return r?.n ?? 'عضو';
}

/** After a message is stored: returns it, and if this call created it, marks it read for the sender, broadcasts and pushes. */
async function deliver(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, senderId: string, id: string, conv: { kind: string; title: string | null }, clientId: string, createdId: string | null) {
  const saved = await first<{ id: string; created_at: string; body: string; media_id: string | null }>(env, 'SELECT id, created_at, body, media_id FROM messages WHERE sender_id = ? AND client_id = ?', senderId, clientId);
  const sender = await first<{ photo_id: string | null }>(env, 'SELECT p.photo_id FROM users u LEFT JOIN persons p ON p.id = u.person_id WHERE u.id = ?', senderId);
  const senderName = await displayName(env, senderId);
  const message = { id: saved!.id, conversationId: id, senderId, senderName, body: saved!.body, createdAt: saved!.created_at, clientId, mediaId: saved!.media_id, senderPhotoId: sender?.photo_id ?? null };
  if (saved!.id === createdId) {
    await run(env, 'UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?', saved!.created_at, id, senderId);
    const stub = env.CHAT.get(env.CHAT.idFromName(id));
    ctx.waitUntil(stub.fetch('https://chat/broadcast', { method: 'POST', body: JSON.stringify({ type: 'message', message }) }).then(() => undefined, () => undefined));
    const recipients = conv.kind === 'channel'
      ? await all<{ id: string }>(env, `SELECT u.id FROM users u WHERE u.status = 'active' AND u.id != ? AND NOT EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = ? AND cm.user_id = u.id AND cm.muted = 1) AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = u.id AND b.blocked_id = ?)`, senderId, id, senderId)
      : await all<{ id: string }>(env, `SELECT cm.user_id AS id FROM conversation_members cm WHERE cm.conversation_id = ? AND cm.user_id != ? AND cm.muted = 0 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = cm.user_id AND b.blocked_id = ?)`, id, senderId, senderId);
    const title = conv.kind === 'direct' ? senderName : conv.title ?? 'محادثة';
    ctx.waitUntil(pushToUsers(env, recipients.map((r) => r.id), title, saved!.media_id ? 'صورة جديدة' : 'رسالة جديدة', { type: 'message', conversationId: id }));
  }
  return message;
}

export const social = new Hono<AppEnv>()
  // WebSocket upgrade: the access token travels in Sec-WebSocket-Protocol ("bearer, <jwt>") so it never lands in URLs or logs.
  .get('/conversations/:id/live', async (c) => {
    const proto = (c.req.header('sec-websocket-protocol') ?? '').split(',').map((s) => s.trim());
    const token = proto[0] === 'bearer' ? proto[1] : undefined;
    if (!token) throw new ApiError(401, 'unauthenticated', 'سجّل الدخول');
    const { actor, status } = await actorFromToken(c.env, token);
    if (status !== 'active' || !(await isMember(c.env, c.req.param('id'), actor.userId))) throw forbidden();
    const stub = c.env.CHAT.get(c.env.CHAT.idFromName(c.req.param('id')));
    const headers = new Headers(c.req.raw.headers); headers.set('x-user-id', actor.userId);
    return stub.fetch(new Request(c.req.raw.url, { headers }));
  })
  .use('*', authed, active)
  .get('/announcements', async (c) => {
    const a = c.get('actor'); const kind = c.req.query('kind'); const before = c.req.query('before');
    const rows = await all<Record<string, unknown>>(c.env, `SELECT an.id, an.kind, an.title, an.body, an.branch_id AS branchId, an.image_key AS imageId, an.author_id AS authorId, b.name AS branchName, an.created_at AS createdAt,
      COALESCE(p.full_name, 'اللجنة') AS authorName,
      (SELECT COUNT(*) FROM announcement_reactions r WHERE r.announcement_id = an.id AND r.kind = 'condolence') AS condolence,
      (SELECT COUNT(*) FROM announcement_reactions r WHERE r.announcement_id = an.id AND r.kind = 'congrats') AS congrats,
      (SELECT kind FROM announcement_reactions r WHERE r.announcement_id = an.id AND r.user_id = ?) AS myReaction
      FROM announcements an LEFT JOIN branches b ON b.id = an.branch_id LEFT JOIN users u ON u.id = an.author_id LEFT JOIN persons p ON p.id = u.person_id
      WHERE an.deleted_at IS NULL AND (an.branch_id IS NULL OR an.branch_id = ? OR ? = 1) AND (? IS NULL OR an.kind = ?) AND (? IS NULL OR an.created_at < ?)
      ORDER BY an.created_at DESC LIMIT 30`, a.userId, a.branchId, seesAll(a.role) ? 1 : 0, kind ?? null, kind ?? null, before ?? null, before ?? null);
    return c.json(rows.map(({ condolence, congrats, ...r }) => ({ ...r, reactions: { condolence, congrats } })));
  })
  .post('/announcements', async (c) => {
    const a = c.get('actor');
    const input = parse(announcementSchema, await body(c.req.raw));
    if (!canPostAnnouncement(a, input.branchId)) throw forbidden();
    const id = uid();
    await run(c.env, 'INSERT INTO announcements (id, kind, title, body, branch_id, author_id) VALUES (?,?,?,?,?,?)', id, input.kind, input.title, input.body, input.branchId, a.userId);
    await audit(c.env, a.userId, 'announcement.create', 'announcement', id, { branchId: input.branchId });
    const audience = await all<{ id: string }>(c.env, `SELECT id FROM users WHERE status = 'active' AND deleted_at IS NULL AND id != ? AND (? IS NULL OR branch_id = ? OR role IN ('high_committee','orphans_committee'))`, a.userId, input.branchId, input.branchId);
    c.executionCtx.waitUntil(pushToUsers(c.env, audience.map((u) => u.id), `${KIND_LABEL[input.kind]}: ${input.title}`, 'إعلان جديد من العائلة', { type: 'announcement', id }));
    return c.json({ id }, 201);
  })
  .delete('/announcements/:id', async (c) => {
    const a = c.get('actor');
    const an = await first<{ branch_id: string | null; author_id: string | null; image_key: string | null }>(c.env, 'SELECT branch_id, author_id, image_key FROM announcements WHERE id = ? AND deleted_at IS NULL', c.req.param('id'));
    if (!an) throw notFound();
    if (an.author_id !== a.userId && a.role !== 'high_committee') throw forbidden();
    await run(c.env, 'UPDATE announcements SET deleted_at = ? WHERE id = ?', nowIso(), c.req.param('id'));
    await removeMedia(c.env, [an.image_key]);
    await audit(c.env, a.userId, 'announcement.delete', 'announcement', c.req.param('id'));
    return c.json({ ok: true });
  })
  .post('/announcements/:id/react', async (c) => {
    const a = c.get('actor'); const { kind } = parse(reactSchema, await body(c.req.raw));
    const an = await first<{ branch_id: string | null }>(c.env, 'SELECT branch_id FROM announcements WHERE id = ? AND deleted_at IS NULL', c.req.param('id'));
    if (!an || (an.branch_id && an.branch_id !== a.branchId && !seesAll(a.role))) throw notFound();
    const existing = await first<{ kind: string }>(c.env, 'SELECT kind FROM announcement_reactions WHERE announcement_id = ? AND user_id = ?', c.req.param('id'), a.userId);
    if (existing?.kind === kind) await run(c.env, 'DELETE FROM announcement_reactions WHERE announcement_id = ? AND user_id = ?', c.req.param('id'), a.userId);
    else await run(c.env, 'INSERT INTO announcement_reactions (announcement_id, user_id, kind) VALUES (?,?,?) ON CONFLICT DO UPDATE SET kind = excluded.kind', c.req.param('id'), a.userId, kind);
    return c.json({ ok: true, myReaction: existing?.kind === kind ? null : kind });
  })
  .get('/conversations', async (c) => {
    const a = c.get('actor');
    const rows = await all<Record<string, unknown>>(c.env, `SELECT cv.id, cv.kind,
        CASE WHEN cv.kind = 'direct' THEN (SELECT COALESCE(p.full_name, 'عضو') FROM conversation_members cm2 JOIN users u ON u.id = cm2.user_id LEFT JOIN persons p ON p.id = u.person_id WHERE cm2.conversation_id = cv.id AND cm2.user_id != ?) ELSE cv.title END AS title,
        CASE WHEN cv.kind = 'direct' THEN (SELECT p.photo_id FROM conversation_members cm2 JOIN users u ON u.id = cm2.user_id LEFT JOIN persons p ON p.id = u.person_id WHERE cm2.conversation_id = cv.id AND cm2.user_id != ?) END AS photoId,
        (SELECT CASE WHEN m.media_id IS NOT NULL THEN CASE WHEN m.body = '' THEN 'صورة' ELSE 'صورة: ' || m.body END ELSE m.body END FROM messages m WHERE m.conversation_id = cv.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS lastMessage,
        (SELECT created_at FROM messages m WHERE m.conversation_id = cv.id ORDER BY m.created_at DESC LIMIT 1) AS lastAt,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = cv.id AND m.deleted_at IS NULL AND m.sender_id != ? AND m.created_at > COALESCE(cm.last_read_at, '')) AS unread,
        COALESCE(cm.muted, 0) AS muted
      FROM conversations cv LEFT JOIN conversation_members cm ON cm.conversation_id = cv.id AND cm.user_id = ?
      WHERE cv.id = ? OR cm.user_id IS NOT NULL
      ORDER BY cv.id = ? DESC, lastAt DESC`, a.userId, a.userId, a.userId, a.userId, FAMILY_CHANNEL_ID, FAMILY_CHANNEL_ID);
    return c.json(rows.map((r) => ({ ...r, muted: !!r.muted })));
  })
  .post('/conversations', async (c) => {
    const a = c.get('actor'); const input = parse(conversationCreateSchema, await body(c.req.raw));
    if (input.kind === 'direct') {
      if (input.userId === a.userId) throw new ApiError(400, 'validation', 'لا يمكنك مراسلة نفسك');
      const other = await first(c.env, `SELECT id FROM users WHERE id = ? AND status = 'active' AND deleted_at IS NULL`, input.userId);
      if (!other) throw notFound('المستخدم غير موجود');
      if (await first(c.env, 'SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', a.userId, input.userId, input.userId, a.userId)) throw new ApiError(403, 'blocked', 'لا يمكن بدء محادثة مع هذا الشخص');
      const key = [a.userId, input.userId].sort().join(':');
      const existing = await first<{ id: string }>(c.env, 'SELECT id FROM conversations WHERE direct_key = ?', key);
      if (existing) return c.json({ id: existing.id });
      const id = uid();
      await c.env.DB.batch([
        stmt(c.env, `INSERT INTO conversations (id, kind, direct_key, created_by) VALUES (?, 'direct', ?, ?)`, id, key, a.userId),
        stmt(c.env, 'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?), (?, ?)', id, a.userId, id, input.userId),
      ]);
      return c.json({ id }, 201);
    }
    const id = uid();
    const members = [...new Set([a.userId, ...input.memberIds])];
    const valid: { id: string }[] = [];
    for (let i = 0; i < members.length; i += 90) { // D1: at most 100 bound parameters
      const part = members.slice(i, i + 90);
      valid.push(...(await all<{ id: string }>(c.env, `SELECT id FROM users WHERE status = 'active' AND deleted_at IS NULL AND id IN (${part.map(() => '?').join(',')})`, ...part)));
    }
    await c.env.DB.batch([
      stmt(c.env, `INSERT INTO conversations (id, kind, title, created_by) VALUES (?, 'group', ?, ?)`, id, input.title, a.userId),
      ...valid.map((u) => stmt(c.env, 'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', id, u.id)),
    ]);
    return c.json({ id }, 201);
  })
  .get('/conversations/:id/messages', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const before = c.req.query('before') ?? null;
    const rows = await all(c.env, `SELECT m.id, m.conversation_id AS conversationId, COALESCE(m.sender_id, '') AS senderId, m.body, m.created_at AS createdAt, m.client_id AS clientId, m.media_id AS mediaId, p.photo_id AS senderPhotoId,
        COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = m.sender_id ORDER BY created_at DESC LIMIT 1), 'حساب محذوف') AS senderName
      FROM messages m LEFT JOIN users u ON u.id = m.sender_id LEFT JOIN persons p ON p.id = u.person_id
      WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND (? IS NULL OR m.created_at < ?)
        AND (m.sender_id IS NULL OR m.sender_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?))
      ORDER BY m.created_at DESC LIMIT 50`, id, before, before, a.userId);
    return c.json(rows);
  })
  .post('/conversations/:id/messages', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const input = parse(messageSchema, await body(c.req.raw));
    const conv = await first<{ kind: string; title: string | null }>(c.env, 'SELECT kind, title FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    const msgId = uid();
    // Idempotent on (sender, clientId): the offline outbox can retry safely.
    await run(c.env, 'INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id) VALUES (?,?,?,?,?)', msgId, id, a.userId, input.body, input.clientId);
    return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, input.clientId, msgId), 201);
  })
  // D46: a photo message. The body is the JPEG; clientId in the query keeps retries idempotent. No caption.
  .post('/conversations/:id/images', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const clientId = c.req.query('clientId') ?? '';
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw new ApiError(400, 'validation', 'طلب غير صالح');
    // Optional caption, sent with the photo in the query (the request body is the JPEG itself).
    const caption = (c.req.query('caption') ?? '').trim();
    if (caption.length > 1000) throw new ApiError(400, 'validation', 'التعليق طويل، الحد 1000 حرف');
    const conv = await first<{ kind: string; title: string | null }>(c.env, 'SELECT kind, title FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    const prior = await first<{ id: string }>(c.env, 'SELECT id FROM messages WHERE sender_id = ? AND client_id = ?', a.userId, clientId);
    if (prior) return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, clientId, null), 201);
    const msgId = uid();
    const mediaId = await putMedia(c.env, c.req.raw, 'chat', msgId, a.userId);
    const r = await run(c.env, `INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id, media_id) VALUES (?,?,?,?,?,?)`, msgId, id, a.userId, caption, clientId, mediaId);
    if (!r.meta.changes) await removeMedia(c.env, [mediaId]); // a parallel retry won
    return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, clientId, msgId), 201);
  })
  .post('/conversations/:id/read', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    await run(c.env, `INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?,?,?) ON CONFLICT DO UPDATE SET last_read_at = excluded.last_read_at`, id, a.userId, nowIso());
    return c.json({ ok: true });
  })
  .post('/conversations/:id/mute', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const { muted } = (await body(c.req.raw)) as { muted?: boolean };
    await run(c.env, `INSERT INTO conversation_members (conversation_id, user_id, muted) VALUES (?,?,?) ON CONFLICT DO UPDATE SET muted = excluded.muted`, id, a.userId, muted ? 1 : 0);
    return c.json({ ok: true });
  })
  .post('/blocks', async (c) => {
    const a = c.get('actor'); const { userId } = parse(blockSchema, await body(c.req.raw));
    if (userId === a.userId) throw new ApiError(400, 'validation', 'لا يمكنك حظر نفسك');
    await run(c.env, 'INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)', a.userId, userId);
    return c.json({ ok: true });
  })
  .delete('/blocks/:userId', async (c) => {
    await run(c.env, 'DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', c.get('actor').userId, c.req.param('userId'));
    return c.json({ ok: true });
  })
  .post('/reports', async (c) => {
    const a = c.get('actor'); const input = parse(reportSchema, await body(c.req.raw));
    const id = uid();
    // D46: only account and memorial photos are reported by id; chat and announcement images go through their message or announcement.
    if (input.mediaId && !(await first(c.env, `SELECT 1 FROM media WHERE id = ? AND kind IN ('avatar','memorial') AND deleted_at IS NULL`, input.mediaId))) throw notFound('الصورة غير موجودة');
    await run(c.env, 'INSERT INTO reports (id, reporter_id, message_id, user_id, announcement_id, media_id, reason) VALUES (?,?,?,?,?,?,?)', id, a.userId, input.messageId ?? null, input.userId ?? null, input.announcementId ?? null, input.mediaId ?? null, input.reason);
    await audit(c.env, a.userId, 'report.create', 'report', id);
    // Tell the high committee without putting the reported text on lock screens.
    const mods = await all<{ id: string }>(c.env, `SELECT id FROM users WHERE role = 'high_committee' AND status = 'active' AND deleted_at IS NULL`);
    c.executionCtx.waitUntil(pushToUsers(c.env, mods.map((m) => m.id), 'بلاغ جديد', input.announcementId ? 'وصل بلاغ عن إعلان، افتح التطبيق للمراجعة' : input.mediaId ? 'وصل بلاغ عن صورة، افتح التطبيق للمراجعة' : 'وصل بلاغ عن محادثة، افتح التطبيق للمراجعة', { type: 'report' }).catch(() => undefined));
    return c.json({ id }, 201);
  });
