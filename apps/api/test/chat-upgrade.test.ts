// D59: replies, reactions, edit/delete, pin, search, read receipts, voice, announcement cards. Fake users, test DB only.
import { describe, it, expect, beforeAll } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';

beforeAll(seedRegistry);

async function direct() {
  const a = await makeUser('member', { branchId: B1 }); const b = await makeUser('member', { branchId: B1 }); const out = await makeUser('member', { branchId: B1 });
  const id = (await api('/conversations', { token: a.token, body: { kind: 'direct', userId: b.userId } })).json.id as string;
  return { a, b, out, id };
}
let n = 0;
const send = (id: string, token: string, body: string, extra: Record<string, unknown> = {}) => api(`/conversations/${id}/messages`, { token, body: { body, clientId: `cu-${++n}-${Date.now()}`, ...extra } });

/** A minimal file that starts like an M4A (ftyp box, brand "M4A "); the server only checks the container header. */
function fakeM4a(size = 2000) {
  const b = new Uint8Array(size); b.set([0, 0, 0, 0x20], 0); b.set([...'ftypM4A '].map((ch) => ch.charCodeAt(0)), 4); return b;
}
const voice = (id: string, token: string, bytes: Uint8Array, q: string) => SELF.fetch(`https://api.test/v1/conversations/${id}/voice?${q}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/mp4' }, body: bytes });

describe('chat upgrade (D59)', () => {
  it('reply quotes the original; a reply to another conversation is dropped; the quote hides a blocked sender', async () => {
    const { a, b, id } = await direct();
    const orig = (await send(id, a.token, 'الرسالة الأصلية')).json;
    const reply = (await send(id, b.token, 'ردّي', { replyToId: orig.id })).json;
    expect(reply.replyTo).toMatchObject({ id: orig.id, body: 'الرسالة الأصلية', kind: 'text' });
    const other = await direct();
    const stray = (await send(other.id, other.a.token, 'رد غريب', { replyToId: orig.id })).json;
    expect(stray.replyTo).toBeNull();
    // A third person in the family channel replies to b; a, who blocked b, sees the quote hidden.
    const c = await makeUser('member', { branchId: B1 });
    const fromB = (await send('family-channel', b.token, 'من ب في القناة')).json;
    await send('family-channel', c.token, 'رد على ب', { replyToId: fromB.id });
    await api('/blocks', { token: a.token, body: { userId: b.userId } });
    const seen = (await api('/conversations/family-channel/messages', { token: a.token })).json.find((m: any) => m.body === 'رد على ب');
    expect(seen.replyTo).toMatchObject({ body: 'رسالة محذوفة', senderName: '' });
  });

  it('reactions: one per person, toggled, counted; non-members refused', async () => {
    const { a, b, out, id } = await direct();
    const m = (await send(id, a.token, 'تفاعل')).json;
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: '❤️' } })).json.reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }]);
    await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: a.token, body: { emoji: '❤️' } });
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: '🤲' } })).json.reactions).toEqual([{ emoji: '❤️', count: 1, mine: false }, { emoji: '🤲', count: 1, mine: true }]);
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: '🤲' } })).json.reactions).toEqual([{ emoji: '❤️', count: 1, mine: false }]);
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: '💩' } })).status).toBe(400);
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: 'كلام' } })).status).toBe(400);
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: b.token, body: { emoji: '🔥' } })).json.reactions).toEqual([{ emoji: '❤️', count: 1, mine: false }, { emoji: '🔥', count: 1, mine: true }]);
    expect((await api(`/messages/${m.id}/reaction`, { method: 'PUT', token: out.token, body: { emoji: '❤️' } })).status).toBe(404);
    expect((await api(`/messages/${m.id}`, { token: a.token })).json.reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }, { emoji: '🔥', count: 1, mine: false }]);
    expect((await api(`/messages/${m.id}`, { token: out.token })).status).toBe(404);
  });

  it('edit: own text within 15 minutes, first text kept; others and late edits refused', async () => {
    const { a, b, id } = await direct();
    const m = (await send(id, a.token, 'قبل')).json;
    expect((await api(`/messages/${m.id}`, { method: 'PATCH', token: b.token, body: { body: 'تزوير' } })).status).toBe(403);
    const e = (await api(`/messages/${m.id}`, { method: 'PATCH', token: a.token, body: { body: 'بعد' } })).json;
    expect(e.body).toBe('بعد'); expect(e.editedAt).toBeTruthy();
    await api(`/messages/${m.id}`, { method: 'PATCH', token: a.token, body: { body: 'بعد ثانية' } });
    const row = await env.DB.prepare('SELECT original_body FROM messages WHERE id = ?').bind(m.id).first<{ original_body: string }>();
    expect(row!.original_body).toBe('قبل');
    await env.DB.prepare('UPDATE messages SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - 16 * 60_000).toISOString(), m.id).run();
    expect((await api(`/messages/${m.id}`, { method: 'PATCH', token: a.token, body: { body: 'متأخر' } })).status).toBe(409);
  });

  it('delete for everyone: own only, hidden from the list, unpinned, text kept for reports', async () => {
    const { a, b, id } = await direct();
    const m = (await send(id, a.token, 'سأحذفها')).json;
    await api(`/conversations/${id}/pin`, { method: 'PUT', token: b.token, body: { messageId: m.id } });
    expect((await api(`/messages/${m.id}`, { method: 'DELETE', token: b.token })).status).toBe(403);
    expect((await api(`/messages/${m.id}`, { method: 'DELETE', token: a.token })).status).toBe(200);
    expect((await api(`/conversations/${id}/messages`, { token: b.token })).json.find((x: any) => x.id === m.id)).toBeUndefined();
    expect((await api(`/conversations/${id}/meta`, { token: b.token })).json.pinned).toBeNull();
    expect((await env.DB.prepare('SELECT body FROM messages WHERE id = ?').bind(m.id).first<{ body: string }>())!.body).toBe('سأحذفها');
  });

  it('pin: any member in a chat; only the high committee in the family channel (audited)', async () => {
    const { a, id } = await direct();
    const m = (await send(id, a.token, 'مهم')).json;
    expect((await api(`/conversations/${id}/pin`, { method: 'PUT', token: a.token, body: { messageId: m.id } })).status).toBe(200);
    expect((await api(`/conversations/${id}/meta`, { token: a.token })).json.pinned.id).toBe(m.id);
    const member = await makeUser('member', { branchId: B1 }); const hc = await makeUser('high_committee');
    const cm = (await send('family-channel', member.token, 'للتثبيت')).json;
    expect((await api('/conversations/family-channel/meta', { token: member.token })).json.canPin).toBe(false);
    expect((await api('/conversations/family-channel/pin', { method: 'PUT', token: member.token, body: { messageId: cm.id } })).status).toBe(403);
    expect((await api('/conversations/family-channel/pin', { method: 'PUT', token: hc.token, body: { messageId: cm.id } })).status).toBe(200);
    expect(await env.DB.prepare(`SELECT 1 AS x FROM audit_log WHERE action = 'chat.pin' AND entity_id = 'family-channel'`).first()).toBeTruthy();
    await api('/conversations/family-channel/pin', { method: 'PUT', token: hc.token, body: { messageId: null } });
  });

  it('search: members only, blocked senders hidden, LIKE wildcards are literal', async () => {
    const { a, b, out, id } = await direct();
    await send(id, a.token, 'موعد العزاء بعد العصر'); await send(id, b.token, 'نسبة 100% مؤكد');
    expect((await api(`/conversations/${id}/search?q=${encodeURIComponent('العزاء')}`, { token: b.token })).json).toHaveLength(1);
    expect((await api(`/conversations/${id}/search?q=${encodeURIComponent('%')}`, { token: b.token })).json).toHaveLength(0); // too short
    expect((await api(`/conversations/${id}/search?q=${encodeURIComponent('0%')}`, { token: a.token })).json).toHaveLength(1);
    expect((await api(`/conversations/${id}/search?q=${encodeURIComponent('_ـ')}`, { token: a.token })).json).toHaveLength(0);
    expect((await api(`/conversations/${id}/search?q=abc`, { token: out.token })).status).toBe(403);
    await api('/blocks', { token: b.token, body: { userId: a.userId } });
    expect((await api(`/conversations/${id}/search?q=${encodeURIComponent('العزاء')}`, { token: b.token })).json).toHaveLength(0);
  });

  it('read receipts are reciprocal and never for the family channel', async () => {
    const { a, b, id } = await direct();
    await send(id, a.token, 'هل قرأت؟');
    await api(`/conversations/${id}/read`, { token: b.token, body: {} });
    expect((await api(`/conversations/${id}/meta`, { token: a.token })).json.readAt).toBeNull(); // a has receipts off
    expect((await api(`/conversations/${id}/meta`, { token: a.token })).json.memberCount).toBe(2); // D63: header line
    await api('/me/chat-settings', { method: 'PUT', token: a.token, body: { readReceipts: true } });
    expect((await api('/me', { token: a.token })).json.readReceipts).toBe(true);
    expect((await api(`/conversations/${id}/meta`, { token: a.token })).json.readAt).toEqual([]); // b has them off
    await api('/me/chat-settings', { method: 'PUT', token: b.token, body: { readReceipts: true } });
    const readAt = (await api(`/conversations/${id}/meta`, { token: a.token })).json.readAt;
    expect(readAt).toHaveLength(1); expect(readAt[0]).toBeTruthy();
    expect((await api('/conversations/family-channel/meta', { token: a.token })).json.readAt).toBeNull();
  });

  it('voice: m4a only, size and length capped, members only; listed as voice with an old-app fallback', async () => {
    const { a, b, out, id } = await direct();
    const ok = await voice(id, a.token, fakeM4a(), 'clientId=voice-client-01&durationMs=4200&wave=0135797531');
    expect(ok.status).toBe(201);
    const msg = await ok.json<any>();
    expect(msg).toMatchObject({ kind: 'voice', durationMs: 4200, waveform: '0135797531', mediaId: null, body: 'رسالة صوتية، حدّث التطبيق لسماعها' });
    const file = await SELF.fetch(`https://api.test/v1/media/${msg.voiceId}`, { headers: { authorization: `Bearer ${b.token}` } });
    expect(file.status).toBe(200); expect(file.headers.get('content-type')).toBe('audio/mp4'); await file.arrayBuffer();
    expect((await SELF.fetch(`https://api.test/v1/media/${msg.voiceId}`, { headers: { authorization: `Bearer ${out.token}` } })).status).toBe(404);
    expect((await voice(id, a.token, new TextEncoder().encode('x'.repeat(200)), 'clientId=voice-client-02&durationMs=3000')).status).toBe(415);
    expect((await voice(id, a.token, fakeM4a(1_300_000), 'clientId=voice-client-03&durationMs=3000')).status).toBe(413);
    expect((await voice(id, a.token, fakeM4a(), 'clientId=voice-client-04&durationMs=999999')).status).toBe(400);
    expect((await voice(id, out.token, fakeM4a(), 'clientId=voice-client-05&durationMs=3000')).status).toBe(403);
    // D62: a malformed waveform is dropped, the message still goes.
    const odd = await voice(id, a.token, fakeM4a(), 'clientId=voice-client-06&durationMs=3000&wave=<script>');
    expect(odd.status).toBe(201); expect((await odd.json<any>()).waveform).toBeNull();
    expect((await api('/conversations', { token: b.token })).json.find((x: any) => x.id === id).lastMessage).toBe('رسالة صوتية');
    // Deleting it removes the file.
    await api(`/messages/${msg.id}`, { method: 'DELETE', token: a.token });
    expect(await env.MEDIA.get(msg.voiceId)).toBeNull();
  });

  it('a family-wide announcement appears once as a card in the family channel; a branch one does not; deleting removes the card', async () => {
    const hc = await makeUser('high_committee'); const rep = await makeUser('branch_rep', { branchId: B1 }); const m = await makeUser('member', { branchId: B1 });
    const an = (await api('/announcements', { token: hc.token, body: { kind: 'wedding', title: 'فرح تجريبي' } })).json;
    await api('/announcements', { token: rep.token, body: { kind: 'meeting', title: 'اجتماع فرع تجريبي', branchId: B1 } });
    const msgs = (await api('/conversations/family-channel/messages', { token: m.token })).json;
    const cards = msgs.filter((x: any) => x.kind === 'announcement');
    expect(cards.filter((x: any) => x.refId === an.id)).toHaveLength(1);
    expect(cards.find((x: any) => x.body.includes('اجتماع فرع'))).toBeUndefined();
    expect((await api(`/messages/${cards[0].id}`, { method: 'DELETE', token: hc.token })).status).toBe(400);
    await api(`/announcements/${an.id}`, { method: 'DELETE', token: hc.token });
    expect((await api('/conversations/family-channel/messages', { token: m.token })).json.find((x: any) => x.refId === an.id)).toBeUndefined();
  });

  it('the high committee can hear a reported voice message from a chat it is not in; reports show the first text of an edit', async () => {
    const { a, b, id } = await direct();
    const v = await (await voice(id, a.token, fakeM4a(), 'clientId=voice-client-r1&durationMs=2000')).json<any>();
    const hc = await makeUser('high_committee');
    expect((await SELF.fetch(`https://api.test/v1/media/${v.voiceId}`, { headers: { authorization: `Bearer ${hc.token}` } })).status).toBe(404);
    await api('/reports', { token: b.token, body: { messageId: v.id, reason: 'تسجيل مسيء' } });
    const heard = await SELF.fetch(`https://api.test/v1/media/${v.voiceId}`, { headers: { authorization: `Bearer ${hc.token}` } });
    expect(heard.status).toBe(200); await heard.arrayBuffer();
    const t = (await send(id, a.token, 'نص مسيء')).json;
    await api(`/messages/${t.id}`, { method: 'PATCH', token: a.token, body: { body: 'نص مهذب' } });
    await api('/reports', { token: b.token, body: { messageId: t.id, reason: 'عدّلها بعد الإساءة' } });
    const reports = (await api('/admin/reports', { token: hc.token })).json;
    expect(reports.find((r: any) => r.messageId === t.id)).toMatchObject({ messageBody: 'نص مهذب', messageOriginal: 'نص مسيء' });
    expect(reports.find((r: any) => r.messageId === v.id)).toMatchObject({ messageVoiceId: v.voiceId, messageMediaId: null });
  });
});

describe('group picture (D64)', () => {
  const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...[...'JFIF\0\x01\x01\0\0\x01\0\x01\0\0'].map((c) => c.charCodeAt(0)), 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, ...new Array(32).fill(0x55), 0xff, 0xd9]);
  const put = (id: string, token: string) => SELF.fetch(`https://api.test/v1/conversations/${id}/photo`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body: jpeg() });
  it('the creator or the high committee sets it; members see it in the list; others cannot read it', async () => {
    const owner = await makeUser('member', { branchId: B1 });
    const member = await makeUser('member', { branchId: B1 });
    const outsider = await makeUser('member', { branchId: B1 });
    const hc = await makeUser('high_committee');
    const g = (await api('/conversations', { token: owner.token, body: { kind: 'group', title: 'مجموعة تجريبية', memberIds: [member.userId, hc.userId] } })).json.id;
    expect((await put(g, member.token)).status).toBe(403);
    expect((await put(g, outsider.token)).status).toBe(404);
    const r = await put(g, owner.token); expect(r.status).toBe(200);
    const { photoId } = await r.json<{ photoId: string }>();
    expect((await api('/conversations', { token: member.token })).json.find((x: { id: string }) => x.id === g).photoId).toBe(photoId);
    const meta = (await api(`/conversations/${g}/meta`, { token: member.token })).json;
    expect(meta).toMatchObject({ photoId, canEditPhoto: false });
    expect((await api(`/conversations/${g}/meta`, { token: owner.token })).json.canEditPhoto).toBe(true);
    expect((await SELF.fetch(`https://api.test/v1/media/${photoId}`, { headers: { authorization: `Bearer ${member.token}` } })).status).toBe(200);
    expect((await SELF.fetch(`https://api.test/v1/media/${photoId}`, { headers: { authorization: `Bearer ${outsider.token}` } })).status).toBe(404);
    // Replacing it removes the old file; it can be reported by id; the high committee can remove it.
    const r2 = await put(g, hc.token); expect(r2.status).toBe(200);
    const second = (await r2.json<{ photoId: string }>()).photoId;
    expect(await env.MEDIA.get(photoId)).toBeNull();
    expect((await api('/reports', { token: member.token, body: { mediaId: second, reason: 'صورة مخالفة' } })).status).toBe(201);
    expect((await api(`/admin/media/${second}`, { method: 'DELETE', token: hc.token })).status).toBe(200);
    expect((await api(`/conversations/${g}/meta`, { token: member.token })).json.photoId).toBeNull();
    expect(await env.DB.prepare(`SELECT 1 FROM audit_log WHERE action = 'group.photo.set' AND entity_id = ?`).bind(g).first()).not.toBeNull();
    // Not for direct chats or the family channel.
    expect((await put('family-channel', hc.token)).status).toBe(404);
  });
});
