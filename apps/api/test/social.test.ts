import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';

beforeAll(seedRegistry);

describe('chat, safety and account deletion', () => {
  it('direct chat, idempotent send, non-members are refused', async () => {
    const a = await makeUser('member', { branchId: B1 });
    const b = await makeUser('member', { branchId: B1 });
    const c = await makeUser('member', { branchId: B1 });
    const conv = await api('/conversations', { token: a.token, body: { kind: 'direct', userId: b.userId } });
    const id = conv.json.id;
    const m1 = await api(`/conversations/${id}/messages`, { token: a.token, body: { body: 'السلام عليكم', clientId: 'client-0001' } });
    const m2 = await api(`/conversations/${id}/messages`, { token: a.token, body: { body: 'السلام عليكم', clientId: 'client-0001' } });
    expect(m1.json.id).toBe(m2.json.id);
    expect((await api(`/conversations/${id}/messages`, { token: b.token })).json).toHaveLength(1);
    expect((await api(`/conversations/${id}/messages`, { token: c.token })).status).toBe(403);
    const list = (await api('/conversations', { token: b.token })).json;
    expect(list.find((x: any) => x.id === id).unread).toBe(1);
    expect(list[0].id).toBe('family-channel'); // pinned
  });
  it('empty message is a field error', async () => {
    const a = await makeUser('member', { branchId: B1 });
    const r = await api('/conversations/family-channel/messages', { token: a.token, body: { body: '   ', clientId: 'client-0002' } });
    expect(r.status).toBe(400); expect(r.json.fields.body).toBe('الرسالة فارغة');
  });
  it('block hides messages and prevents new direct chats; report is stored', async () => {
    const a = await makeUser('member', { branchId: B1 });
    const b = await makeUser('member', { branchId: B1 });
    await api('/conversations/family-channel/messages', { token: b.token, body: { body: 'رسالة من ب', clientId: 'client-b-001' } });
    await api('/blocks', { token: a.token, body: { userId: b.userId } });
    const msgs = (await api('/conversations/family-channel/messages', { token: a.token })).json;
    expect(msgs.find((m: any) => m.body === 'رسالة من ب')).toBeUndefined();
    expect((await api('/conversations', { token: b.token, body: { kind: 'direct', userId: a.userId } })).status).toBe(403);
    expect((await api('/reports', { token: a.token, body: { userId: b.userId, reason: 'إساءة' } })).status).toBe(201);
  });
  it('announcement reactions toggle', async () => {
    const hc = await makeUser('high_committee');
    const an = await api('/announcements', { token: hc.token, body: { kind: 'death', title: 'إعلان وفاة تجريبي' } });
    const m = await makeUser('member', { branchId: B1 });
    expect((await api(`/announcements/${an.json.id}/react`, { token: m.token, body: { kind: 'condolence' } })).json.myReaction).toBe('condolence');
    const list = (await api('/announcements', { token: m.token })).json;
    expect(list.find((a: any) => a.id === an.json.id).reactions.condolence).toBe(1);
    expect((await api(`/announcements/${an.json.id}/react`, { token: m.token, body: { kind: 'condolence' } })).json.myReaction).toBeNull();
  });
  it('account deletion removes login, sessions and message text; registry person stays', async () => {
    const u = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    await api('/conversations/family-channel/messages', { token: u.token, body: { body: 'سأحذف حسابي', clientId: 'client-del-1' } });
    expect((await api('/me', { method: 'DELETE', token: u.token })).status).toBe(200);
    expect(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(u.userId).first()).toBeNull();
    expect(await env.DB.prepare('SELECT 1 FROM sessions WHERE user_id = ?').bind(u.userId).first()).toBeNull();
    expect(await env.DB.prepare(`SELECT 1 FROM messages WHERE body = 'سأحذف حسابي'`).first()).toBeNull();
    expect(await env.DB.prepare(`SELECT 1 FROM persons WHERE id = 'p-c3'`).first()).not.toBeNull();
    expect((await api('/me', { token: u.token })).status).toBe(401);
  });
});
