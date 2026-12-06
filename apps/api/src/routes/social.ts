import { Hono } from 'hono';
import { DurableObject } from 'cloudflare:workers';
import { announcementSchema, reactSchema, canPostAnnouncement, conversationCreateSchema, messageSchema, reportSchema, blockSchema, messageEditSchema, messageReactSchema, pinSchema, chatSettingsSchema, CHAT_EDIT_MINUTES, VOICE_MAX_SECONDS, type Message, type MessageKind, type ChatEvent, type ConversationMeta, type Reaction } from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, body, forbidden, notFound, parse, uid, nowIso } from '../lib/http';
import { all, first, run, audit, stmt } from '../lib/db';
import { putMedia, putVoice, removeMedia } from '../lib/media';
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
/** D59: one place that turns message rows into what the app shows, for one viewer: reply quote, reactions, blocks. */
const MSG_COLS = `m.id, m.conversation_id AS conversationId, COALESCE(m.sender_id, '') AS senderId, m.body, m.created_at AS createdAt, m.client_id AS clientId,
  m.media_id AS rawMedia, m.kind, m.duration_ms AS durationMs, m.waveform, m.ref_id AS refId, m.edited_at AS editedAt, p.photo_id AS senderPhotoId,
  COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = m.sender_id ORDER BY created_at DESC LIMIT 1), 'حساب محذوف') AS senderName,
  r.id AS rId, r.kind AS rKind, r.body AS rBody, r.deleted_at AS rDeleted, r.sender_id AS rSender,
  COALESCE(rp.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = r.sender_id ORDER BY created_at DESC LIMIT 1), 'حساب محذوف') AS rName`;
const MSG_FROM = `FROM messages m LEFT JOIN users u ON u.id = m.sender_id LEFT JOIN persons p ON p.id = u.person_id
  LEFT JOIN messages r ON r.id = m.reply_to_id AND r.conversation_id = m.conversation_id LEFT JOIN users ru ON ru.id = r.sender_id LEFT JOIN persons rp ON rp.id = ru.person_id`;
/** Hides messages from people this viewer blocked, as before. */
const NOT_BLOCKED = `(m.sender_id IS NULL OR m.sender_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?))`;
const VOICE_FALLBACK = 'رسالة صوتية، حدّث التطبيق لسماعها';
const preview = (kind: string, body: string) => (kind === 'voice' ? 'رسالة صوتية' : kind === 'image' ? (body ? `صورة: ${body}` : 'صورة') : body).slice(0, 140);

type MsgRow = Record<string, string | number | null>;
async function shape(env: Env, viewerId: string, rows: MsgRow[]): Promise<Message[]> {
  if (!rows.length) return [];
  const blocked = new Set((await all<{ b: string }>(env, 'SELECT blocked_id AS b FROM blocks WHERE blocker_id = ?', viewerId)).map((x) => x.b));
  const reactions = new Map<string, Reaction[]>();
  const ids = rows.map((r) => String(r.id));
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const rs = await all<{ message_id: string; emoji: string; n: number; mine: number }>(env, `SELECT message_id, emoji, COUNT(*) AS n, MAX(user_id = ?) AS mine FROM message_reactions
      WHERE message_id IN (${part.map(() => '?').join(',')}) AND user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) GROUP BY message_id, emoji ORDER BY MIN(created_at)`, viewerId, ...part, viewerId);
    for (const r of rs) reactions.set(r.message_id, [...(reactions.get(r.message_id) ?? []), { emoji: r.emoji, count: r.n, mine: !!r.mine }]);
  }
  return rows.map((r) => {
    const kind = (r.kind ?? 'text') as MessageKind;
    const rKind = (r.rKind ?? 'text') as MessageKind;
    const hiddenReply = r.rDeleted || (r.rSender && blocked.has(String(r.rSender)));
    return {
      id: String(r.id), conversationId: String(r.conversationId), senderId: String(r.senderId), senderName: String(r.senderName), createdAt: String(r.createdAt), clientId: String(r.clientId),
      body: kind === 'voice' ? VOICE_FALLBACK : String(r.body ?? ''), kind,
      mediaId: kind === 'image' ? (r.rawMedia as string | null) : null, voiceId: kind === 'voice' ? (r.rawMedia as string | null) : null,
      durationMs: r.durationMs as number | null, waveform: kind === 'voice' ? (r.waveform as string | null) ?? null : null, refId: r.refId as string | null, editedAt: r.editedAt as string | null, senderPhotoId: r.senderPhotoId as string | null,
      replyTo: r.rId ? { id: String(r.rId), senderName: hiddenReply ? '' : String(r.rName), body: hiddenReply ? 'رسالة محذوفة' : preview(rKind, String(r.rBody ?? '')), kind: hiddenReply ? 'text' : rKind } : null,
      reactions: reactions.get(String(r.id)) ?? [],
    };
  });
}
async function messageFor(env: Env, viewerId: string, messageId: string): Promise<Message | null> {
  const row = await first<MsgRow>(env, `SELECT ${MSG_COLS} ${MSG_FROM} WHERE m.id = ? AND m.deleted_at IS NULL`, messageId);
  return row ? (await shape(env, viewerId, [row]))[0]! : null;
}
async function broadcast(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, conversationId: string, event: ChatEvent) {
  const stub = env.CHAT.get(env.CHAT.idFromName(conversationId));
  ctx.waitUntil(stub.fetch('https://chat/broadcast', { method: 'POST', body: JSON.stringify(event) }).then(() => undefined, () => undefined));
}
async function displayName(env: Env, userId: string) {
  const r = await first<{ n: string | null }>(env, `SELECT COALESCE(p.full_name, (SELECT full_name FROM join_requests j WHERE j.user_id = u.id ORDER BY created_at DESC LIMIT 1)) AS n FROM users u LEFT JOIN persons p ON p.id = u.person_id WHERE u.id = ?`, userId);
  return r?.n ?? 'عضو';
}
/** A message this viewer may act on: in a conversation they belong to, not deleted, sender not blocked by them. */
async function visibleMessage(env: Env, viewerId: string, messageId: string) {
  const m = await first<{ id: string; conversation_id: string; sender_id: string | null; kind: string; created_at: string; media_id: string | null; body: string; original_body: string | null }>(env,
    `SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.created_at, m.media_id, m.body, m.original_body FROM messages m WHERE m.id = ? AND m.deleted_at IS NULL AND ${NOT_BLOCKED}`, messageId, viewerId);
  if (!m || !(await isMember(env, m.conversation_id, viewerId))) throw notFound('الرسالة غير موجودة');
  return m;
}

/** After a message is stored: returns it, and if this call created it, marks it read for the sender, broadcasts and pushes. */
async function deliver(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, senderId: string, id: string, conv: { kind: string; title: string | null }, clientId: string, createdId: string | null, opts: { push?: boolean } = {}) {
  const saved = await first<{ id: string }>(env, 'SELECT id FROM messages WHERE sender_id = ? AND client_id = ?', senderId, clientId);
  const message = (await messageFor(env, senderId, saved!.id))!;
  if (saved!.id === createdId) {
    await run(env, 'UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?', message.createdAt, id, senderId);
    // The broadcast copy carries no per-viewer data: reactions are empty on a new message; the reply quote is refetched by clients that blocked its sender.
    await broadcast(env, ctx, id, { type: 'message', message: { ...message, reactions: [] } });
    if (opts.push === false) return message;
    const recipients = conv.kind === 'channel'
      ? await all<{ id: string }>(env, `SELECT u.id FROM users u WHERE u.status = 'active' AND u.id != ? AND NOT EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = ? AND cm.user_id = u.id AND cm.muted = 1) AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = u.id AND b.blocked_id = ?)`, senderId, id, senderId)
      : await all<{ id: string }>(env, `SELECT cm.user_id AS id FROM conversation_members cm WHERE cm.conversation_id = ? AND cm.user_id != ? AND cm.muted = 0 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = cm.user_id AND b.blocked_id = ?)`, id, senderId, senderId);
    const title = conv.kind === 'direct' ? message.senderName : conv.title ?? 'محادثة';
    ctx.waitUntil(pushToUsers(env, recipients.map((r) => r.id), title, message.kind === 'voice' ? 'رسالة صوتية' : message.kind === 'image' ? 'صورة جديدة' : 'رسالة جديدة', { type: 'message', conversationId: id }));
  }
  return message;
}

/** D59: a family-wide announcement also appears as a card in the family channel. No second push: the announcement already sent one. */
async function announceInChannel(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, authorId: string, announcementId: string, label: string, title: string) {
  const clientId = `ann-${announcementId}`.slice(0, 64);
  const msgId = uid();
  await run(env, `INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id, kind, ref_id) VALUES (?,?,?,?,?, 'announcement', ?)`, msgId, FAMILY_CHANNEL_ID, authorId, `${label}: ${title}`, clientId, announcementId);
  await deliver(env, ctx, authorId, FAMILY_CHANNEL_ID, { kind: 'channel', title: null }, clientId, msgId, { push: false });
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
    if (input.branchId && !(await first(c.env, 'SELECT 1 FROM branches WHERE id = ? AND archived_at IS NULL', input.branchId))) throw new ApiError(400, 'branch_archived', 'هذا الفرع مؤرشف');
    const id = uid();
    await run(c.env, 'INSERT INTO announcements (id, kind, title, body, branch_id, author_id) VALUES (?,?,?,?,?,?)', id, input.kind, input.title, input.body, input.branchId, a.userId);
    await audit(c.env, a.userId, 'announcement.create', 'announcement', id, { branchId: input.branchId });
    // Branch announcements stay out of the family channel, which every branch reads.
    if (!input.branchId) await announceInChannel(c.env, c.executionCtx, a.userId, id, KIND_LABEL[input.kind] ?? 'إعلان', input.title);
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
    const card = await first<{ id: string }>(c.env, `SELECT id FROM messages WHERE kind = 'announcement' AND ref_id = ? AND deleted_at IS NULL`, c.req.param('id'));
    if (card) { await run(c.env, 'UPDATE messages SET deleted_at = ? WHERE id = ?', nowIso(), card.id); await broadcast(c.env, c.executionCtx, FAMILY_CHANNEL_ID, { type: 'delete', id: card.id }); }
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
        CASE WHEN cv.kind = 'direct' THEN (SELECT p.photo_id FROM conversation_members cm2 JOIN users u ON u.id = cm2.user_id LEFT JOIN persons p ON p.id = u.person_id WHERE cm2.conversation_id = cv.id AND cm2.user_id != ?) WHEN cv.kind = 'group' THEN cv.photo_id END AS photoId,
        (SELECT CASE WHEN m.kind = 'voice' THEN 'رسالة صوتية' WHEN m.kind = 'image' OR m.media_id IS NOT NULL THEN CASE WHEN m.body = '' THEN 'صورة' ELSE 'صورة: ' || m.body END ELSE m.body END FROM messages m WHERE m.conversation_id = cv.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS lastMessage,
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
    const rows = await all<MsgRow>(c.env, `SELECT ${MSG_COLS} ${MSG_FROM}
      WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND (? IS NULL OR m.created_at < ?) AND ${NOT_BLOCKED}
      ORDER BY m.created_at DESC LIMIT 50`, id, before, before, a.userId);
    return c.json(await shape(c.env, a.userId, rows));
  })
  // D59: what the screen needs besides messages: pinned message, who may pin, read receipts.
  .get('/conversations/:id/meta', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const conv = await first<{ kind: 'channel' | 'group' | 'direct'; title: string | null; pinned_message_id: string | null; photo_id: string | null; created_by: string | null }>(c.env, 'SELECT kind, title, pinned_message_id, photo_id, created_by FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    const mine = await first<{ muted: number; read_receipts: number }>(c.env, `SELECT COALESCE((SELECT muted FROM conversation_members WHERE conversation_id = ? AND user_id = ?), 0) AS muted, read_receipts FROM users WHERE id = ?`, id, a.userId, a.userId);
    const pinned = conv.pinned_message_id ? await first<MsgRow>(c.env, `SELECT ${MSG_COLS} ${MSG_FROM} WHERE m.id = ? AND m.deleted_at IS NULL AND ${NOT_BLOCKED}`, conv.pinned_message_id, a.userId) : null;
    // Receipts are reciprocal and never for the family channel: only members who turned them on, and only if the viewer did too.
    const readAt = conv.kind !== 'channel' && mine?.read_receipts
      ? (await all<{ at: string }>(c.env, `SELECT COALESCE(cm.last_read_at, '') AS at FROM conversation_members cm JOIN users u ON u.id = cm.user_id
          WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.read_receipts = 1 AND u.status = 'active'`, id, a.userId)).map((r) => r.at)
      : null;
    const other = conv.kind === 'direct' ? await first<{ n: string; photo: string | null }>(c.env, `SELECT COALESCE(p.full_name, 'عضو') AS n, p.photo_id AS photo FROM conversation_members cm JOIN users u ON u.id = cm.user_id LEFT JOIN persons p ON p.id = u.person_id WHERE cm.conversation_id = ? AND cm.user_id != ?`, id, a.userId) : null;
    const title = conv.kind === 'direct' ? other?.n ?? 'محادثة' : conv.title ?? 'محادثة';
    // D63: for the header line under the title.
    const members = await first<{ n: number }>(c.env, `SELECT COUNT(*) AS n FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.status = 'active' AND u.deleted_at IS NULL`, id);
    const meta: ConversationMeta = { id, kind: conv.kind, title, muted: !!mine?.muted, pinned: pinned ? (await shape(c.env, a.userId, [pinned]))[0]! : null,
      canPin: conv.kind !== 'channel' || a.role === 'high_committee', receipts: !!mine?.read_receipts, readAt, memberCount: members?.n ?? 0, photoId: conv.kind === 'group' ? conv.photo_id : other?.photo ?? null,
      canEditPhoto: conv.kind === 'group' && (conv.created_by === a.userId || a.role === 'high_committee') };
    return c.json(meta);
  })
  .get('/conversations/:id/search', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const q = (c.req.query('q') ?? '').trim();
    if (q.length < 2) return c.json([]);
    const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    const rows = await all<MsgRow>(c.env, `SELECT ${MSG_COLS} ${MSG_FROM}
      WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND m.kind IN ('text','image','announcement') AND m.body LIKE ? ESCAPE '\\' AND ${NOT_BLOCKED}
      ORDER BY m.created_at DESC LIMIT 30`, id, like, a.userId);
    return c.json(await shape(c.env, a.userId, rows));
  })
  .post('/conversations/:id/messages', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const input = parse(messageSchema, await body(c.req.raw));
    const conv = await first<{ kind: string; title: string | null }>(c.env, 'SELECT kind, title FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    const msgId = uid();
    const replyTo = input.replyToId ? await first<{ id: string }>(c.env, 'SELECT id FROM messages WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL', input.replyToId, id) : null;
    // Idempotent on (sender, clientId): the offline outbox can retry safely.
    await run(c.env, 'INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id, reply_to_id) VALUES (?,?,?,?,?,?)', msgId, id, a.userId, input.body, input.clientId, replyTo?.id ?? null);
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
    const r = await run(c.env, `INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id, media_id, kind) VALUES (?,?,?,?,?,?, 'image')`, msgId, id, a.userId, caption, clientId, mediaId);
    if (!r.meta.changes) await removeMedia(c.env, [mediaId]); // a parallel retry won
    return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, clientId, msgId), 201);
  })
  // D59: a voice message. The body is the AAC/M4A recording; clientId and durationMs in the query.
  .post('/conversations/:id/voice', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const clientId = c.req.query('clientId') ?? '';
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw new ApiError(400, 'validation', 'طلب غير صالح');
    const durationMs = Math.round(Number(c.req.query('durationMs') ?? '0'));
    if (!Number.isFinite(durationMs) || durationMs < 500 || durationMs > VOICE_MAX_SECONDS * 1000 + 1500) throw new ApiError(400, 'validation', `الرسالة الصوتية بين نصف ثانية و${VOICE_MAX_SECONDS / 60} دقائق`);
    // D62: loudness bars drawn by the sender's phone while recording, one digit 0-9 each. Anything else is dropped, not refused.
    const wave = c.req.query('wave') ?? ''; const waveform = /^[0-9]{8,64}$/.test(wave) ? wave : null;
    const conv = await first<{ kind: string; title: string | null }>(c.env, 'SELECT kind, title FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    const prior = await first<{ id: string }>(c.env, 'SELECT id FROM messages WHERE sender_id = ? AND client_id = ?', a.userId, clientId);
    if (prior) return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, clientId, null), 201);
    const msgId = uid();
    const mediaId = await putVoice(c.env, c.req.raw, msgId, a.userId);
    const r = await run(c.env, `INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, client_id, media_id, kind, duration_ms, waveform) VALUES (?,?,?,'',?,?, 'voice', ?, ?)`, msgId, id, a.userId, clientId, mediaId, durationMs, waveform);
    if (!r.meta.changes) await removeMedia(c.env, [mediaId]);
    return c.json(await deliver(c.env, c.executionCtx, a.userId, id, conv, clientId, msgId), 201);
  })
  // D59: one message, for a client refreshing it after a live 'reactions' or 'edit' event.
  .get('/messages/:id', async (c) => {
    const a = c.get('actor'); const m = await visibleMessage(c.env, a.userId, c.req.param('id'));
    return c.json(await messageFor(c.env, a.userId, m.id));
  })
  // D59: edit own text (or photo caption) within 15 minutes. The first text is kept for the committee's review of reports.
  .patch('/messages/:id', async (c) => {
    const a = c.get('actor'); const { body: text } = parse(messageEditSchema, await body(c.req.raw));
    const m = await visibleMessage(c.env, a.userId, c.req.param('id'));
    if (m.sender_id !== a.userId) throw forbidden();
    if (m.kind !== 'text' && m.kind !== 'image') throw new ApiError(400, 'validation', 'لا يمكن تعديل هذه الرسالة');
    if (Date.now() - Date.parse(m.created_at) > CHAT_EDIT_MINUTES * 60_000) throw new ApiError(409, 'edit_window', `يمكن التعديل خلال ${CHAT_EDIT_MINUTES} دقيقة من الإرسال فقط`);
    if (text === m.body) return c.json(await messageFor(c.env, a.userId, m.id));
    await run(c.env, 'UPDATE messages SET body = ?, edited_at = ?, original_body = COALESCE(original_body, ?) WHERE id = ?', text, nowIso(), m.body, m.id);
    const msg = (await messageFor(c.env, a.userId, m.id))!;
    await broadcast(c.env, c.executionCtx, m.conversation_id, { type: 'edit', message: { ...msg, reactions: [] } });
    return c.json(msg);
  })
  // D59: delete own message for everyone. The row (and its text) stays for reports; a photo or voice file is removed.
  .delete('/messages/:id', async (c) => {
    const a = c.get('actor');
    const m = await visibleMessage(c.env, a.userId, c.req.param('id'));
    if (m.sender_id !== a.userId) throw forbidden();
    if (m.kind === 'announcement') throw new ApiError(400, 'validation', 'تُحذف بطاقة الإعلان بحذف الإعلان نفسه');
    await c.env.DB.batch([
      stmt(c.env, 'UPDATE messages SET deleted_at = ? WHERE id = ?', nowIso(), m.id),
      stmt(c.env, 'UPDATE conversations SET pinned_message_id = NULL WHERE pinned_message_id = ?', m.id),
    ]);
    if (m.media_id) await removeMedia(c.env, [m.media_id]);
    await broadcast(c.env, c.executionCtx, m.conversation_id, { type: 'delete', id: m.id });
    return c.json({ ok: true });
  })
  // D59: one reaction per person per message; the same emoji again, or null, removes it.
  .put('/messages/:id/reaction', async (c) => {
    const a = c.get('actor'); const { emoji } = parse(messageReactSchema, await body(c.req.raw));
    const m = await visibleMessage(c.env, a.userId, c.req.param('id'));
    const had = await first<{ emoji: string }>(c.env, 'SELECT emoji FROM message_reactions WHERE message_id = ? AND user_id = ?', m.id, a.userId);
    if (!emoji || had?.emoji === emoji) await run(c.env, 'DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?', m.id, a.userId);
    else await run(c.env, 'INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?,?,?) ON CONFLICT DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at', m.id, a.userId, emoji);
    await broadcast(c.env, c.executionCtx, m.conversation_id, { type: 'reactions', id: m.id });
    return c.json(await messageFor(c.env, a.userId, m.id));
  })
  // D59: pin one message. In the family channel only the high committee pins; in groups and 1:1 chats any member.
  .put('/conversations/:id/pin', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    const conv = await first<{ kind: string }>(c.env, 'SELECT kind FROM conversations WHERE id = ?', id);
    if (!conv) throw notFound();
    if (conv.kind === 'channel' && a.role !== 'high_committee') throw forbidden();
    const { messageId } = parse(pinSchema, await body(c.req.raw));
    if (messageId && !(await first(c.env, 'SELECT 1 FROM messages WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL', messageId, id))) throw notFound('الرسالة غير موجودة');
    await run(c.env, 'UPDATE conversations SET pinned_message_id = ? WHERE id = ?', messageId, id);
    if (conv.kind === 'channel') await audit(c.env, a.userId, messageId ? 'chat.pin' : 'chat.unpin', 'conversation', id, { messageId });
    await broadcast(c.env, c.executionCtx, id, { type: 'pin' });
    return c.json({ ok: true });
  })
  .put('/me/chat-settings', async (c) => {
    const { readReceipts } = parse(chatSettingsSchema, await body(c.req.raw));
    await run(c.env, 'UPDATE users SET read_receipts = ? WHERE id = ?', readReceipts ? 1 : 0, c.get('actor').userId);
    return c.json({ readReceipts });
  })
  .post('/conversations/:id/read', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!(await isMember(c.env, id, a.userId))) throw forbidden();
    await run(c.env, `INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?,?,?) ON CONFLICT DO UPDATE SET last_read_at = excluded.last_read_at`, id, a.userId, nowIso());
    // A bare signal (no who or when): clients with receipts on refetch the conversation's meta, which applies reciprocity.
    if (id !== FAMILY_CHANNEL_ID) await broadcast(c.env, c.executionCtx, id, { type: 'read' });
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
    // D46: only account, memorial and (D64) group photos are reported by id; chat and announcement images go through their message or announcement.
    if (input.mediaId && !(await first(c.env, `SELECT 1 FROM media WHERE id = ? AND kind IN ('avatar','memorial','group') AND deleted_at IS NULL`, input.mediaId))) throw notFound('الصورة غير موجودة');
    await run(c.env, 'INSERT INTO reports (id, reporter_id, message_id, user_id, announcement_id, media_id, reason) VALUES (?,?,?,?,?,?,?)', id, a.userId, input.messageId ?? null, input.userId ?? null, input.announcementId ?? null, input.mediaId ?? null, input.reason);
    await audit(c.env, a.userId, 'report.create', 'report', id);
    // Tell the high committee without putting the reported text on lock screens.
    const mods = await all<{ id: string }>(c.env, `SELECT id FROM users WHERE role = 'high_committee' AND status = 'active' AND deleted_at IS NULL`);
    c.executionCtx.waitUntil(pushToUsers(c.env, mods.map((m) => m.id), 'بلاغ جديد', input.announcementId ? 'وصل بلاغ عن إعلان، افتح التطبيق للمراجعة' : input.mediaId ? 'وصل بلاغ عن صورة، افتح التطبيق للمراجعة' : 'وصل بلاغ عن محادثة، افتح التطبيق للمراجعة', { type: 'report' }).catch(() => undefined));
    return c.json({ id }, 201);
  });
