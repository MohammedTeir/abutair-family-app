import { describe, it, expect, beforeAll } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { stripJpegMetadata } from '../src/lib/media';
import { api, makeUser, seedRegistry, B1, B2 } from './helpers';

beforeAll(seedRegistry);

const seg = (marker: number, payload: number[]) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** A JPEG-shaped fixture: JFIF, EXIF with a GPS tag, XMP, a comment, a quantisation table, then the scan. */
export function fixtureJpeg(extra = 0) {
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, ascii('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...seg(0xe1, [...ascii('Exif\0\0'), ...ascii('GPSLatitude 31.5017 GPSLongitude 34.4668')]),
    ...seg(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>gps</x:xmpmeta>')),
    ...seg(0xfe, ascii('taken at home')),
    ...seg(0xdb, new Array(65).fill(1)),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]), ...new Array(16 + extra).fill(0x55),
    0xff, 0xd9,
  ]);
}
const text = (u: Uint8Array) => String.fromCharCode(...u);

async function upload(path: string, token: string, bytes: Uint8Array | string, method = 'PUT') {
  const res = await SELF.fetch(`https://api.test/v1${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body: bytes });
  const t = await res.text(); let json: any = null; try { json = JSON.parse(t); } catch { json = t; }
  return { status: res.status, json };
}
async function fetchMedia(id: string, token?: string) {
  const res = await SELF.fetch(`https://api.test/v1/media/${id}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.status, bytes: new Uint8Array(await res.arrayBuffer()), cache: res.headers.get('cache-control') };
}

describe('JPEG metadata stripping', () => {
  it('removes EXIF (GPS), XMP and comments and keeps JFIF, tables and the scan', () => {
    const src = fixtureJpeg();
    const out = stripJpegMetadata(src);
    expect(text(src)).toContain('GPSLatitude');
    expect(text(out)).not.toMatch(/GPS|Exif|xmpmeta|taken at home/);
    expect(text(out)).toContain('JFIF');
    expect([...out.slice(-2)]).toEqual([0xff, 0xd9]);
    expect(out.length).toBeLessThan(src.length);
  });
  it('refuses files that are not JPEG or are cut short', () => {
    expect(() => stripJpegMetadata(new TextEncoder().encode('\x89PNG\r\n'))).toThrow();
    expect(() => stripJpegMetadata(fixtureJpeg().slice(0, 30))).toThrow();
  });
});

describe('own account photo (men only)', () => {
  it('an adult man sets his photo; members see it without metadata; signed-out requests are refused', async () => {
    const man = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const r = await upload('/me/photo', man.token, fixtureJpeg());
    expect(r.status).toBe(200);
    const other = await makeUser('member', { branchId: B2 });
    const got = await fetchMedia(r.json.photoId, other.token);
    expect(got.status).toBe(200);
    expect(text(got.bytes)).not.toContain('GPS');
    expect(got.cache).toContain('immutable');
    expect((await fetchMedia(r.json.photoId)).status).toBe(401);
    const me = (await api('/me', { token: man.token })).json;
    expect(me.photoId).toBe(r.json.photoId);
  });
  it('replacing the photo deletes the old one; removing clears it', async () => {
    const man = await makeUser('member', { branchId: B2, personId: 'p-f2' });
    const first = (await upload('/me/photo', man.token, fixtureJpeg())).json.photoId;
    const second = (await upload('/me/photo', man.token, fixtureJpeg(4))).json.photoId;
    expect(second).not.toBe(first);
    expect((await fetchMedia(first, man.token)).status).toBe(404);
    expect(await env.MEDIA.get(first)).toBeNull();
    expect((await api('/me/photo', { method: 'DELETE', token: man.token })).status).toBe(200);
    expect((await fetchMedia(second, man.token)).status).toBe(404);
  });
  it('refuses women, minors, accounts without a registry record, non-JPEG and oversized files', async () => {
    const woman = await makeUser('member', { branchId: B1, personId: 'p-w2' });
    expect((await upload('/me/photo', woman.token, fixtureJpeg())).json.error).toBe('photo_not_allowed');
    const boy = await makeUser('member', { branchId: B1, personId: 'p-c1' });
    expect((await upload('/me/photo', boy.token, fixtureJpeg())).json.error).toBe('photo_not_allowed');
    const loose = await makeUser('member', { branchId: B1 });
    expect((await upload('/me/photo', loose.token, fixtureJpeg())).status).toBe(409);
    const man = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    expect((await upload('/me/photo', man.token, 'not an image')).status).toBe(415);
    expect((await upload('/me/photo', man.token, fixtureJpeg(450_000))).status).toBe(413);
  });
});

describe('memorial photo', () => {
  it('the rep of the branch sets it for a male martyr; another branch rep and living people are refused', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const r = await upload('/admin/persons/p-f1/photo', rep.token, fixtureJpeg());
    expect(r.status).toBe(200);
    const other = await makeUser('branch_rep', { branchId: B2 });
    expect((await upload('/admin/persons/p-f1/photo', other.token, fixtureJpeg())).status).toBe(403);
    expect((await upload('/admin/persons/p-c3/photo', rep.token, fixtureJpeg())).status).toBe(400);
    await env.DB.prepare(`INSERT OR IGNORE INTO persons (id, full_name, gender, vital_status) VALUES ('p-dw', 'متوفاة', 'f', 'deceased')`).run();
    const hc = await makeUser('high_committee');
    expect((await upload('/admin/persons/p-dw/photo', hc.token, fixtureJpeg())).json.error).toBe('photo_not_allowed');
  });
});

describe('announcement image and moderation', () => {
  it('only the author adds it; it follows the announcement branch; the high committee removes it', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const an = (await api('/announcements', { token: rep.token, body: { kind: 'graduation', title: 'تخرج تجريبي', body: '', branchId: B1 } })).json;
    const other = await makeUser('branch_rep', { branchId: B1 });
    expect((await upload(`/announcements/${an.id}/image`, other.token, fixtureJpeg())).status).toBe(403);
    const img = (await upload(`/announcements/${an.id}/image`, rep.token, fixtureJpeg())).json.imageId;
    const b1 = await makeUser('member', { branchId: B1 });
    const b2 = await makeUser('member', { branchId: B2 });
    expect((await fetchMedia(img, b1.token)).status).toBe(200);
    expect((await fetchMedia(img, b2.token)).status).toBe(404);
    const list = (await api('/announcements', { token: b1.token })).json;
    expect(list.find((x: any) => x.id === an.id).imageId).toBe(img);
    expect((await api(`/admin/media/${img}`, { method: 'DELETE', token: b1.token })).status).toBe(403);
    const hc = await makeUser('high_committee');
    expect((await api(`/admin/media/${img}`, { method: 'DELETE', token: hc.token })).status).toBe(200);
    expect((await fetchMedia(img, b1.token)).status).toBe(404);
  });
});

describe('chat photos', () => {
  it('a member sends a photo once per clientId; outsiders cannot read it; the list says صورة', async () => {
    const a = await makeUser('member', { branchId: B1 });
    const b = await makeUser('member', { branchId: B1 });
    const conv = (await api('/conversations', { token: a.token, body: { kind: 'direct', userId: b.userId } })).json.id;
    const first = await upload(`/conversations/${conv}/images?clientId=img-client-0001`, a.token, fixtureJpeg(), 'POST');
    expect(first.status).toBe(201);
    const again = await upload(`/conversations/${conv}/images?clientId=img-client-0001`, a.token, fixtureJpeg(), 'POST');
    expect(again.json.id).toBe(first.json.id);
    expect(again.json.mediaId).toBe(first.json.mediaId);
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM media WHERE kind = 'chat' AND uploader_id = ? AND deleted_at IS NULL`).bind(a.userId).first<{ n: number }>())!.n).toBe(1);
    expect((await fetchMedia(first.json.mediaId, b.token)).status).toBe(200);
    const outsider = await makeUser('member', { branchId: B1 });
    expect((await fetchMedia(first.json.mediaId, outsider.token)).status).toBe(404);
    expect((await upload(`/conversations/${conv}/images?clientId=img-client-0002`, outsider.token, fixtureJpeg(), 'POST')).status).toBe(403);
    const list = (await api('/conversations', { token: b.token })).json;
    expect(list.find((x: any) => x.id === conv).lastMessage).toBe('صورة');
    const msgs = (await api(`/conversations/${conv}/messages`, { token: b.token })).json;
    expect(msgs[0].mediaId).toBe(first.json.mediaId);
  });
  it('deleting the account removes its chat photos and own photo', async () => {
    const man = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const other = await makeUser('member', { branchId: B1 });
    const own = (await upload('/me/photo', man.token, fixtureJpeg())).json.photoId;
    const conv = (await api('/conversations', { token: man.token, body: { kind: 'direct', userId: other.userId } })).json.id;
    const sent = (await upload(`/conversations/${conv}/images?clientId=img-client-0003`, man.token, fixtureJpeg(), 'POST')).json.mediaId;
    expect((await api('/me', { method: 'DELETE', token: man.token })).status).toBe(200);
    expect(await env.MEDIA.get(own)).toBeNull();
    expect(await env.MEDIA.get(sent)).toBeNull();
    expect((await env.DB.prepare(`SELECT photo_id FROM persons WHERE id = 'p-c3'`).first<{ photo_id: string | null }>())!.photo_id).toBeNull();
  });
});

describe('reported announcement image', () => {
  it('removing the reported content removes the image and closes the report', async () => {
    const rep = await makeUser('branch_rep', { branchId: B1 });
    const an = (await api('/announcements', { token: rep.token, body: { kind: 'wedding', title: 'فرح تجريبي', body: '', branchId: B1 } })).json;
    const img = (await upload(`/announcements/${an.id}/image`, rep.token, fixtureJpeg())).json.imageId;
    const member = await makeUser('member', { branchId: B1 });
    const report = (await api('/reports', { token: member.token, body: { announcementId: an.id, reason: 'صورة غير مناسبة' } })).json.id;
    const hc = await makeUser('high_committee');
    const open = (await api('/admin/reports', { token: hc.token })).json.find((r: any) => r.id === report);
    expect(open.announcementImageId).toBe(img);
    expect((await api(`/admin/reports/${report}/decide`, { token: hc.token, body: { action: 'remove_message' } })).status).toBe(200);
    expect(await env.MEDIA.get(img)).toBeNull();
    const list = (await api('/announcements', { token: member.token })).json;
    expect(list.find((x: any) => x.id === an.id).imageId).toBeNull();
  });
});

describe('chat photo caption', () => {
  it('sends the typed text with the photo and shows it in the conversation list', async () => {
    const u = await makeUser('member', { branchId: B1 });
    const conv = (await api('/conversations', { token: u.token })).json[0].id;
    const cap = encodeURIComponent('صورة من حفل التخرج');
    const r = await upload(`/conversations/${conv}/images?clientId=caption-test-1&caption=${cap}`, u.token, fixtureJpeg(), 'POST');
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ body: 'صورة من حفل التخرج' });
    expect(r.json.mediaId).toBeTruthy();
    const list = (await api('/conversations', { token: u.token })).json.find((x: any) => x.id === conv);
    expect(list.lastMessage).toBe('صورة: صورة من حفل التخرج');
    expect((await upload(`/conversations/${conv}/images?clientId=caption-test-2&caption=${'a'.repeat(1001)}`, u.token, fixtureJpeg(), 'POST')).status).toBe(400);
  });
});

describe('reporting an account photo (D46)', () => {
  it('a member reports it, the moderator sees it and removes it from the person', async () => {
    const man = await makeUser('member', { branchId: B1, personId: 'p-c3' });
    const ph = (await upload('/me/photo', man.token, fixtureJpeg())).json.photoId as string;
    const other = await makeUser('member', { branchId: B2 });
    expect((await api('/reports', { token: other.token, body: { mediaId: 'nope', reason: 'صورة امرأة أو طفل' } })).status).toBe(404);
    expect((await api('/reports', { token: other.token, body: { mediaId: ph, reason: 'صورة امرأة أو طفل' } })).status).toBe(201);
    const mod = await makeUser('high_committee');
    const row = (await api('/admin/reports', { token: mod.token })).json.find((x: any) => x.mediaId === ph);
    expect(row).toMatchObject({ mediaKind: 'avatar', reportedUserId: man.userId });
    expect((await api(`/admin/reports/${row.id}/decide`, { token: mod.token, body: { action: 'remove_message' } })).status).toBe(200);
    expect((await api('/me', { token: man.token })).json.photoId ?? null).toBeNull();
    expect(await env.MEDIA.get(ph)).toBeNull();
  });
});

describe('aid request documents', () => {
  it('encrypted at rest, max three, only the requester adds, views by the rep are audited and never cached', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    const r = await api('/aid-requests', { token: head.token, body: { type: 'medical', description: 'تقرير طبي مرفق للعلاج' } });
    const id = r.json.id as string;
    const other = await makeUser('member', { branchId: B2 });
    expect((await upload(`/aid-requests/${id}/documents`, other.token, fixtureJpeg(), 'POST')).status).toBe(404);
    const d = await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    expect(d.status).toBe(201);
    const raw = new Uint8Array(await (await env.MEDIA.get(d.json.mediaId))!.arrayBuffer());
    expect(text(raw)).not.toContain('JFIF');
    const enc = await env.DB.prepare('SELECT encrypted FROM media WHERE id = ?').bind(d.json.mediaId).first<{ encrypted: number }>();
    expect(enc?.encrypted).toBe(1);
    await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    expect((await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST')).status).toBe(409);
    expect((await api('/my-aid', { token: head.token })).json.requests[0].documents).toHaveLength(3);

    const rep2 = await makeUser('branch_rep', { branchId: B2 });
    const rep1 = await makeUser('branch_rep', { branchId: B1 });
    const row = (await api('/admin/aid-requests', { token: rep2.token })).json.find((x: any) => x.id === id);
    expect(row.documents[0]).toBe(d.json.mediaId);
    const seen = await fetchMedia(d.json.mediaId, rep2.token);
    expect(seen.status).toBe(200); expect(text(seen.bytes)).toContain('JFIF'); expect(seen.cache).toBe('no-store');
    expect((await fetchMedia(d.json.mediaId, rep1.token)).status).toBe(404);
    expect((await fetchMedia(d.json.mediaId, other.token)).status).toBe(404);
    const audited = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'aid_doc.view' AND actor_id = ?`).bind(rep2.userId).first<{ n: number }>();
    expect(audited?.n).toBe(1);

    expect((await api(`/aid-requests/${id}/documents/${d.json.mediaId}`, { token: head.token, method: 'DELETE' })).status).toBe(200);
    expect((await fetchMedia(d.json.mediaId, rep2.token)).status).toBe(404);
    await api(`/admin/aid-requests/${id}/decide`, { token: rep2.token, body: { status: 'rejected', response: 'لا يوجد دعم حاليًا' } });
    expect((await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST')).status).toBe(409);
  });
  it('the daily job deletes documents 90 days after the request closed', async () => {
    const { purgeOldAidDocs } = await import('../src/routes/aid');
    const head = await makeUser('head', { personId: 'p-f2' });
    const id = (await api('/aid-requests', { token: head.token, body: { type: 'damage', description: 'صورة الضرر في البيت' } })).json.id;
    const d = await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    await env.DB.prepare(`UPDATE aid_requests SET status = 'done', decided_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`).bind(id).run();
    expect(await purgeOldAidDocs(env as any)).toBeGreaterThanOrEqual(1);
    expect((await fetchMedia(d.json.mediaId, head.token)).status).toBe(404);
  });
  it('the backstop deletes documents older than a year even if the request was never closed', async () => {
    const { purgeOldAidDocs } = await import('../src/routes/aid');
    const head = await makeUser('head', { personId: 'p-f2' });
    const id = (await api('/aid-requests', { token: head.token, body: { type: 'medical', description: 'طلب قديم لم يُغلق' } })).json.id;
    const d = await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    await env.DB.prepare(`UPDATE media SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`).bind(d.json.mediaId).run();
    await purgeOldAidDocs(env as any);
    expect(await env.MEDIA.get(d.json.mediaId)).toBeNull();
  });
  it('removes more than 100 files at once (D1 parameter limit)', async () => {
    const { removeMedia } = await import('../src/lib/media');
    const ids = Array.from({ length: 150 }, (_, i) => `bulk-${i}`);
    for (const id of ids) {
      await env.DB.prepare(`INSERT INTO media (id, kind, ref_id, uploader_id, bytes, encrypted) VALUES (?, 'chat', 'x', 'u', 1, 0)`).bind(id).run();
      await env.MEDIA.put(id, 'x');
    }
    await removeMedia(env as any, ids);
    const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM media WHERE id LIKE 'bulk-%' AND deleted_at IS NULL`).first<{ n: number }>();
    expect(left?.n).toBe(0);
    expect(await env.MEDIA.get('bulk-149')).toBeNull();
  });
  it('deleting the account deletes the documents it sent', async () => {
    const head = await makeUser('head', { personId: 'p-f2' });
    const id = (await api('/aid-requests', { token: head.token, body: { type: 'medical', description: 'تقرير طبي للحالة' } })).json.id;
    const d = await upload(`/aid-requests/${id}/documents`, head.token, fixtureJpeg(), 'POST');
    expect(d.status).toBe(201);
    expect((await api('/me', { token: head.token, method: 'DELETE' })).status).toBe(200);
    expect(await env.MEDIA.get(d.json.mediaId)).toBeNull();
  });
});
