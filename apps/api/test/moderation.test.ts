import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';

beforeAll(seedRegistry);

async function reportedMessage() {
  const a = await makeUser('member', { branchId: B1 });
  const b = await makeUser('member', { branchId: B1 });
  const conv = (await api('/conversations', { token: a.token, body: { kind: 'direct', userId: b.userId } })).json;
  const msg = (await api(`/conversations/${conv.id}/messages`, { token: b.token, body: { body: 'نص مسيء', clientId: `c-${crypto.randomUUID()}` } })).json;
  const rep = (await api('/reports', { token: a.token, body: { messageId: msg.id, reason: 'إساءة' } })).json;
  return { a, b, conv, msg, rep };
}

describe('chat report moderation', () => {
  it('only the high committee can list and decide reports', async () => {
    const { rep } = await reportedMessage();
    for (const role of ['member', 'head', 'branch_rep', 'orphans_committee'] as const) {
      const u = await makeUser(role, { branchId: B1 });
      expect((await api('/admin/reports', { token: u.token })).status).toBe(403);
      expect((await api(`/admin/reports/${rep.id}/decide`, { token: u.token, body: { action: 'dismiss' } })).status).toBe(403);
    }
    const hc = await makeUser('high_committee');
    const list = (await api('/admin/reports', { token: hc.token })).json;
    expect(list.find((r: any) => r.id === rep.id).messageBody).toBe('نص مسيء');
  });
  it('remove_message blanks the message for everyone and closes the report', async () => {
    const { a, conv, msg, rep } = await reportedMessage();
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/reports/${rep.id}/decide`, { token: hc.token, body: { action: 'remove_message' } })).status).toBe(200);
    const row = await env.DB.prepare('SELECT body, deleted_at FROM messages WHERE id = ?').bind(msg.id).first<{ body: string; deleted_at: string | null }>();
    expect(row!.body).toBe(''); expect(row!.deleted_at).not.toBeNull();
    const seen = (await api(`/conversations/${conv.id}/messages`, { token: a.token })).json;
    expect(seen.find((m: any) => m.id === msg.id)?.body ?? '').toBe('');
    expect((await api(`/admin/reports/${rep.id}/decide`, { token: hc.token, body: { action: 'dismiss' } })).status).toBe(409);
  });
  it('block_user blocks the sender and revokes their sessions', async () => {
    const { b, rep } = await reportedMessage();
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/reports/${rep.id}/decide`, { token: hc.token, body: { action: 'block_user' } })).status).toBe(200);
    const u = await env.DB.prepare('SELECT status FROM users WHERE id = ?').bind(b.userId).first<{ status: string }>();
    expect(u!.status).toBe('blocked');
    expect((await api('/me', { token: b.token })).status).toBe(401); // token no longer accepted; the app then signs out
  });
  it('dismiss closes without touching the message; unknown action is a field error', async () => {
    const { msg, rep } = await reportedMessage();
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/reports/${rep.id}/decide`, { token: hc.token, body: { action: 'ban' } })).status).toBe(400);
    expect((await api(`/admin/reports/${rep.id}/decide`, { token: hc.token, body: { action: 'dismiss' } })).status).toBe(200);
    const row = await env.DB.prepare('SELECT body FROM messages WHERE id = ?').bind(msg.id).first<{ body: string }>();
    expect(row!.body).toBe('نص مسيء');
    expect((await api('/admin/reports?status=closed', { token: hc.token })).json.some((r: any) => r.id === rep.id)).toBe(true);
  });
});
