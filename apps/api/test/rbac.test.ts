import { describe, it, expect, beforeAll } from 'vitest';
import { api, makeUser, seedRegistry, signIn, B1, B2 } from './helpers';

beforeAll(seedRegistry);

describe('role-based access (server-side)', () => {
  it('member: names only for other households, no orphans, no census, no admin', async () => {
    const m = await makeUser('member', { branchId: B2, personId: 'p-c4' });
    const h = await api('/households/h-1', { token: m.token });
    expect(h.status).toBe(200); expect(h.json.detailLevel).toBe('names');
    expect(JSON.stringify(h.json)).not.toContain('2015-01-01'); // no birth dates
    expect(h.json.houses[0].members[0].orphanKind).toBeNull();
    for (const p of ['/admin/census', '/admin/orphans', '/admin/audit', '/admin/requests', '/admin/export?kind=orphans']) {
      expect((await api(p, { token: m.token })).status, p).toBe(403);
    }
    expect((await api('/persons/p-c1/national-id', { token: m.token })).status).toBe(403);
  });
  it('member sees full details of own household', async () => {
    const m = await makeUser('member', { branchId: B2, personId: 'p-c4' });
    const h = await api('/my-household', { token: m.token });
    expect(h.json.detailLevel).toBe('full'); expect(h.json.head.fullName).toBe('أب ثان');
  });
  it('branch rep: own branch full, other branch names only, census scoped', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await api('/households/h-1', { token: rep.token })).json.detailLevel).toBe('full');
    expect((await api('/households/h-2', { token: rep.token })).json.detailLevel).toBe('names');
    const c = await api('/admin/census?branchId=' + B2, { token: rep.token });
    expect(c.json.scope).toBe('branch'); expect(c.json.branches.map((b: any) => b.id)).toEqual([B1]);
    expect((await api('/admin/orphans/p-c1', { token: rep.token })).status).toBe(200);
    expect((await api('/admin/sponsors', { token: rep.token })).status).toBe(403);
    expect((await api('/admin/audit', { token: rep.token })).status).toBe(403);
  });
  it('branch rep cannot edit another branch or post to everyone', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await api('/admin/persons/p-f2', { method: 'PATCH', token: rep.token, body: { fullName: 'تغيير' } })).status).toBe(403);
    expect((await api('/announcements', { token: rep.token, body: { kind: 'general', title: 'إعلان للجميع', branchId: null } })).status).toBe(403);
    expect((await api('/announcements', { token: rep.token, body: { kind: 'general', title: 'إعلان للفرع', branchId: B2 } })).status).toBe(403);
    expect((await api('/announcements', { token: rep.token, body: { kind: 'meeting', title: 'اجتماع الفرع', branchId: B1 } })).status).toBe(201);
  });
  it('orphans committee edits care and sponsorships; cannot export or manage users', async () => {
    const oc = await makeUser('orphans_committee');
    expect((await api('/admin/orphans/p-c1/care', { method: 'PUT', token: oc.token, body: { providerPersonId: 'p-w1', providerRelation: 'الأم' } })).status).toBe(200);
    expect((await api('/admin/export?kind=orphans', { token: oc.token })).status).toBe(403);
    expect((await api('/admin/users', { token: oc.token })).status).toBe(403);
  });
  it('members cannot read another branch announcement', async () => {
    const hc = await makeUser('high_committee');
    await api('/announcements', { token: hc.token, body: { kind: 'alert', title: 'تنبيه خاص بالفرع ب', branchId: B2 } });
    const m = await makeUser('member', { branchId: B1 });
    const list = await api('/announcements', { token: m.token });
    expect(list.json.find((a: any) => a.title === 'تنبيه خاص بالفرع ب')).toBeUndefined();
  });

  it('nobody changes their own role or status; an unfinished sign-up is listed last, with its day', async () => {
    const hc = await makeUser('high_committee'); const other = await makeUser('high_committee');
    for (const body of [{ role: 'member' }, { role: 'high_committee' }, { status: 'blocked' }]) {
      const r = await api(`/admin/users/${hc.userId}`, { method: 'PATCH', token: hc.token, body });
      expect([r.status, r.json.error]).toEqual([400, 'self_change']);
    }
    expect((await api(`/admin/users/${hc.userId}`, { method: 'PATCH', token: other.token, body: { role: 'orphans_committee' } })).status).toBe(200);
    const pending = await signIn(); // signed in with a phone, never sent a join request
    const list = (await api('/admin/users', { token: other.token })).json as { id: string; fullName: string | null; createdAt: string }[];
    const row = list.find((u) => u.id === pending.userId)!;
    expect(row.fullName).toBeNull(); expect(row.createdAt).toBeTruthy();
    expect(list.slice(list.indexOf(row)).every((u) => u.fullName === null)).toBe(true);
  });
});
