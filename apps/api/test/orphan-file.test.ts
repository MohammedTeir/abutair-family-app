import { describe, it, expect, beforeAll } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { api, makeUser, seedRegistry, B1 } from './helpers';
import { purgeAgedOrphanFiles } from '../src/lib/orphan-file';

beforeAll(seedRegistry);
const put = (token: string, body: unknown, id = 'p-c1') => api(`/admin/orphans/${id}/file`, { method: 'PUT', token, body });

describe('orphan file (D49)', () => {
  it('committees write and read it; secrets are encrypted at rest and revealed only on an audited call', async () => {
    const oc = await makeUser('orphans_committee');
    const r = await put(oc.token, { payMethod: 'wallet', payInstitution: 'محفظة تجريبية', account: '0599 000 111', accountHolder: 'اسم صاحب الحساب', guardianPhone: '0590000001', guardianNationalId: '987654321', addressCurrent: 'عنوان تجريبي مفصل', addressOrigin: 'عنوان أصلي تجريبي', needsReview: true });
    expect(r.status).toBe(200);
    const raw = await env.DB.prepare(`SELECT * FROM orphan_file WHERE person_id = 'p-c1'`).first<Record<string, string>>();
    for (const secret of ['0599000111', '987654321', 'عنوان تجريبي مفصل', 'عنوان أصلي تجريبي']) expect(JSON.stringify(raw)).not.toContain(secret);
    const view = (await api('/admin/orphans/p-c1/file', { token: oc.token })).json;
    expect(view).toMatchObject({ payMethod: 'wallet', payInstitution: 'محفظة تجريبية', guardianPhone: '0590000001', hasAccount: true, hasGuardianNationalId: true, hasAddress: true, needsReview: true });
    expect(JSON.stringify(view)).not.toContain('987654321');
    const rev = await api('/admin/orphans/p-c1/file/reveal', { token: oc.token });
    expect(rev.json).toEqual({ account: '0599000111', guardianNationalId: '987654321', addressCurrent: 'عنوان تجريبي مفصل', addressOrigin: 'عنوان أصلي تجريبي' });
    expect(rev.headers.get('cache-control')).toBe('no-store');
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'orphan.file.reveal' AND entity_id = 'p-c1'`).first<{ n: number }>();
    expect(n!.n).toBe(1);
    const upd = await env.DB.prepare(`SELECT meta FROM audit_log WHERE action = 'orphan.file.update' AND entity_id = 'p-c1'`).first<{ meta: string }>();
    expect(upd!.meta).not.toContain('987654321'); // field names only
  });

  it('a save that leaves out the secrets keeps them; null clears; the care form never touches the file', async () => {
    const hc = await makeUser('high_committee');
    expect((await put(hc.token, { accountHolder: 'اسم جديد', needsReview: false })).status).toBe(200);
    let rev = (await api('/admin/orphans/p-c1/file/reveal', { token: hc.token })).json;
    expect(rev.account).toBe('0599000111');
    await api('/admin/orphans/p-c1/care', { method: 'PUT', token: hc.token, body: { providerName: 'معيل', providerRelation: 'الأم' } });
    rev = (await api('/admin/orphans/p-c1/file/reveal', { token: hc.token })).json;
    expect(rev.guardianNationalId).toBe('987654321');
    await put(hc.token, { addressOrigin: null });
    rev = (await api('/admin/orphans/p-c1/file/reveal', { token: hc.token })).json;
    expect(rev.addressOrigin).toBeNull(); expect(rev.addressCurrent).toBe('عنوان تجريبي مفصل');
  });

  it('the branch rep gets nothing: not in the orphan detail, 403 on the file routes', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const detail = await api('/admin/orphans/p-c1', { token: rep.token });
    expect(detail.status).toBe(200);
    for (const k of ['payMethod', 'account', 'accountHolder', 'guardianPhone', 'addressCurrent', 'file']) expect(JSON.stringify(detail.json)).not.toContain(k);
    expect((await api('/admin/orphans/p-c1/file', { token: rep.token })).status).toBe(403);
    expect((await api('/admin/orphans/p-c1/file/reveal', { token: rep.token })).status).toBe(403);
    expect((await put(rep.token, { accountHolder: 'x y' })).status).toBe(403);
  });

  it('is removed a year after the orphan turns 18, or when the person dies', async () => {
    await env.DB.prepare(`INSERT INTO persons (id, full_name, gender, birth_date) VALUES ('of-old', 'يتيم سابق كبر', 'm', '2000-01-01')`).run();
    const oc = await makeUser('orphans_committee');
    await put(oc.token, { accountHolder: 'صاحب حساب' }, 'of-old');
    await purgeAgedOrphanFiles(env as any);
    expect(await env.DB.prepare(`SELECT 1 FROM orphan_file WHERE person_id = 'of-old'`).first()).toBeNull();
    expect(await env.DB.prepare(`SELECT 1 FROM orphan_file WHERE person_id = 'p-c1'`).first()).not.toBeNull();
  });
});

describe('orphan photo (D49)', () => {
  const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...[...'JFIF\0\x01\x01\0\0\x01\0\x01\0\0'].map((c) => c.charCodeAt(0)), 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, ...new Array(32).fill(0x55), 0xff, 0xd9]);
  const upload = async (path: string, token: string, method = 'PUT') => {
    const res = await SELF.fetch(`https://api.test/v1${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body: jpeg() });
    return { status: res.status, json: await res.json<any>() };
  };
  it('committees add it (any orphan, boy or girl); stored encrypted; only committees read it, never cached, every view audited', async () => {
    const oc = await makeUser('orphans_committee');
    const rep = await makeUser('branch_rep', { branchId: B1 });
    expect((await upload('/admin/orphans/p-c1/photo', rep.token)).status).toBe(403);
    expect((await upload('/admin/orphans/p-c2/photo', oc.token)).status).toBe(200); // a girl: allowed, optional
    const r = await upload('/admin/orphans/p-c1/photo', oc.token);
    expect(r.status).toBe(200);
    const row = await env.DB.prepare('SELECT kind, encrypted FROM media WHERE id = ?').bind(r.json.id).first();
    expect(row).toEqual({ kind: 'orphan', encrypted: 1 });
    const raw = new Uint8Array(await (await env.MEDIA.get(r.json.id))!.arrayBuffer());
    expect(raw[0] === 0xff && raw[1] === 0xd8).toBe(false); // not a readable JPEG in the bucket
    const seen = await SELF.fetch(`https://api.test/v1/media/${r.json.id}`, { headers: { authorization: `Bearer ${oc.token}` } });
    expect(seen.status).toBe(200); expect(seen.headers.get('cache-control')).toBe('no-store');
    const bytes = new Uint8Array(await seen.arrayBuffer()); expect(bytes[0]).toBe(0xff); expect(bytes[1]).toBe(0xd8);
    expect((await SELF.fetch(`https://api.test/v1/media/${r.json.id}`, { headers: { authorization: `Bearer ${rep.token}` } })).status).toBe(404);
    const member = await makeUser('member', { branchId: B1 });
    expect((await SELF.fetch(`https://api.test/v1/media/${r.json.id}`, { headers: { authorization: `Bearer ${member.token}` } })).status).toBe(404);
    const views = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'orphan.photo.view' AND entity_id = 'p-c1'`).first<{ n: number }>();
    expect(views!.n).toBe(1);
    // Not the public person photo.
    expect((await env.DB.prepare(`SELECT photo_id FROM persons WHERE id = 'p-c1'`).first<{ photo_id: string | null }>())!.photo_id).toBeNull();
    expect((await api('/admin/orphans/p-c1/file', { token: oc.token })).json.photoId).toBe(r.json.id);
    // Replacing removes the old one; delete removes it.
    const r2 = await upload('/admin/orphans/p-c1/photo', oc.token);
    expect((await env.DB.prepare('SELECT deleted_at FROM media WHERE id = ?').bind(r.json.id).first<{ deleted_at: string | null }>())!.deleted_at).not.toBeNull();
    expect((await api('/admin/orphans/p-c1/photo', { method: 'DELETE', token: oc.token })).status).toBe(200);
    expect((await env.DB.prepare('SELECT deleted_at FROM media WHERE id = ?').bind(r2.json.id).first<{ deleted_at: string | null }>())!.deleted_at).not.toBeNull();
  });
});
