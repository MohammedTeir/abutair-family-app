// D46: photos. Reading: GET /media/:id, authorised from what the photo belongs to. Writing: per use, so nothing is
// stored without an owner. Women's photos are refused here (owner decision 2026-12-05); for announcement and chat images
// that rule cannot be checked by software and rests on the written rule, reports and removal by the high committee.
import { Hono } from 'hono';
import { ageOn, canEditOrphans, canEditRegistry, canModerate, canReadAid, type Actor } from '@abutair/shared';
import type { AppEnv, Env } from '../env';
import { ApiError, forbidden, notFound, today } from '../lib/http';
import { audit, first, run } from '../lib/db';
import { authed, active } from '../lib/auth';
import { putMedia, readMedia, removeMedia, requirePhotos } from '../lib/media';
import { isMember } from './social';

const seesAll = (a: Actor) => a.role === 'high_committee' || a.role === 'orphans_committee';
const noWomen = () => new ApiError(403, 'photo_not_allowed', 'صور النساء غير مسموحة في التطبيق');

async function groupForPhoto(env: Env, a: Actor, id: string) {
  const g = await first<{ kind: string; created_by: string | null; photo_id: string | null }>(env, 'SELECT kind, created_by, photo_id FROM conversations WHERE id = ?', id);
  if (!g || g.kind !== 'group' || !(await isMember(env, id, a.userId))) throw notFound('المجموعة غير موجودة');
  if (g.created_by !== a.userId && a.role !== 'high_committee') throw new ApiError(403, 'forbidden', 'يغيّر صورة المجموعة من أنشأها أو اللجنة العليا');
  return g;
}
type MediaRow = { id: string; kind: string; ref_id: string; uploader_id: string | null; encrypted: number };

async function canRead(env: Env, a: Actor, m: MediaRow): Promise<boolean> {
  switch (m.kind) {
    case 'avatar': case 'memorial': return true; // every active member, like the names they sit next to
    // D64: a group picture, for its members; the high committee too, to review a report.
    case 'group': return canModerate(a) || (await isMember(env, m.ref_id, a.userId));
    case 'announcement': {
      const an = await first<{ branch_id: string | null }>(env, 'SELECT branch_id FROM announcements WHERE id = ? AND deleted_at IS NULL', m.ref_id);
      return !!an && (!an.branch_id || an.branch_id === a.branchId || seesAll(a));
    }
    case 'chat': case 'voice': {
      // The high committee reviews a reported photo or voice message even in a chat it is not part of (D59).
      if (canModerate(a) && (await first(env, 'SELECT 1 FROM reports WHERE message_id = ?', m.ref_id))) return true;
      const msg = await first<{ conversation_id: string }>(env, 'SELECT conversation_id FROM messages WHERE id = ? AND deleted_at IS NULL', m.ref_id);
      if (!msg || !(await isMember(env, msg.conversation_id, a.userId))) return false;
      // Blocked senders stay hidden, as their text does.
      return !(await first(env, 'SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', a.userId, m.uploader_id));
    }
    case 'aid_doc': {
      const r = await first<{ requested_by: string; branch_id: string }>(env, 'SELECT r.requested_by, h.branch_id FROM aid_requests r JOIN households h ON h.id = r.household_id WHERE r.id = ?', m.ref_id);
      return !!r && (r.requested_by === a.userId || canReadAid(a, r.branch_id));
    }
    case 'orphan': return seesAll(a); // D49: the orphans committee and the high committee only
    default: return false;
  }
}

/** Men only; an adult (or birth date unknown); alive for a self photo, deceased or martyr for a memorial photo. */
async function photoTarget(env: Env, personId: string, purpose: 'self' | 'memorial') {
  const p = await first<{ gender: 'm' | 'f'; vital_status: string; birth_date: string | null; photo_id: string | null; branch_id: string | null }>(env,
    `SELECT p.gender, p.vital_status, p.birth_date, p.photo_id, h.branch_id FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id WHERE p.id = ?`, personId);
  if (!p) throw notFound('الشخص غير موجود');
  if (p.gender !== 'm') throw noWomen();
  if (purpose === 'self') {
    if (p.vital_status !== 'alive') throw forbidden();
    if (p.birth_date && ageOn(p.birth_date, today()) < 18) throw new ApiError(403, 'photo_not_allowed', 'صورة الحساب للبالغين فقط');
  } else if (p.vital_status === 'alive') throw new ApiError(400, 'validation', 'صورة الذكرى للمتوفين والشهداء فقط');
  return p;
}

async function setPersonPhoto(env: Env, personId: string, oldId: string | null, newId: string | null) {
  await run(env, 'UPDATE persons SET photo_id = ? WHERE id = ?', newId, personId);
  if (oldId) await removeMedia(env, [oldId]);
}

export const media = new Hono<AppEnv>()
  .use('*', authed, active)
  .get('/media/:id', async (c) => {
    requirePhotos(c.env);
    const a = c.get('actor');
    const m = await first<MediaRow>(c.env, 'SELECT id, kind, ref_id, uploader_id, encrypted FROM media WHERE id = ? AND deleted_at IS NULL', c.req.param('id'));
    if (!m || !(await canRead(c.env, a, m))) throw notFound('الصورة غير موجودة');
    const bytes = await readMedia(c.env, m.id, !!m.encrypted);
    if (!bytes) throw notFound('الصورة غير موجودة');
    if (m.kind === 'aid_doc' && m.uploader_id !== a.userId) await audit(c.env, a.userId, 'aid_doc.view', 'aid_request', m.ref_id, { mediaId: m.id });
    if (m.kind === 'orphan') await audit(c.env, a.userId, 'orphan.photo.view', 'person', m.ref_id, { mediaId: m.id });
    return new Response(bytes, { headers: {
      'content-type': m.kind === 'voice' ? 'audio/mp4' : 'image/jpeg',
      // Ids are never reused, so a photo can be cached for good; documents are never kept on the phone.
      'cache-control': m.kind === 'aid_doc' || m.kind === 'orphan' ? 'no-store' : 'private, max-age=31536000, immutable',
    } });
  })
  // ---- D64: group picture, set by whoever created the group or the high committee ----
  .put('/conversations/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const g = await groupForPhoto(c.env, a, id);
    const mid = await putMedia(c.env, c.req.raw, 'group', id, a.userId);
    await run(c.env, 'UPDATE conversations SET photo_id = ? WHERE id = ?', mid, id);
    if (g.photo_id) await removeMedia(c.env, [g.photo_id]);
    await audit(c.env, a.userId, 'group.photo.set', 'conversation', id);
    return c.json({ photoId: mid });
  })
  .delete('/conversations/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const g = await groupForPhoto(c.env, a, id);
    if (g.photo_id) { await run(c.env, 'UPDATE conversations SET photo_id = NULL WHERE id = ?', id); await removeMedia(c.env, [g.photo_id]); await audit(c.env, a.userId, 'group.photo.remove', 'conversation', id); }
    return c.json({ ok: true });
  })
  // ---- own account photo ----
  .put('/me/photo', async (c) => {
    const a = c.get('actor');
    if (!a.personId) throw new ApiError(409, 'no_person', 'يُربط حسابك بسجل العائلة أولًا، ثم تضيف صورتك');
    const p = await photoTarget(c.env, a.personId, 'self');
    const id = await putMedia(c.env, c.req.raw, 'avatar', a.personId, a.userId);
    await setPersonPhoto(c.env, a.personId, p.photo_id, id);
    await audit(c.env, a.userId, 'photo.set', 'person', a.personId);
    return c.json({ photoId: id });
  })
  .delete('/me/photo', async (c) => {
    const a = c.get('actor');
    if (!a.personId) return c.json({ ok: true });
    const p = await first<{ photo_id: string | null }>(c.env, 'SELECT photo_id FROM persons WHERE id = ?', a.personId);
    await setPersonPhoto(c.env, a.personId, p?.photo_id ?? null, null);
    await audit(c.env, a.userId, 'photo.remove', 'person', a.personId);
    return c.json({ ok: true });
  })
  // ---- memorial photo, set by the rep of the branch or the high committee ----
  .put('/admin/persons/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const p = await photoTarget(c.env, id, 'memorial');
    if (!p.branch_id ? a.role !== 'high_committee' : !canEditRegistry(a, p.branch_id)) throw forbidden();
    const mid = await putMedia(c.env, c.req.raw, 'memorial', id, a.userId);
    await setPersonPhoto(c.env, id, p.photo_id, mid);
    await audit(c.env, a.userId, 'photo.memorial.set', 'person', id);
    return c.json({ photoId: mid });
  })
  .delete('/admin/persons/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const p = await first<{ photo_id: string | null; branch_id: string | null }>(c.env, 'SELECT p.photo_id, h.branch_id FROM persons p LEFT JOIN household_members hm ON hm.person_id = p.id LEFT JOIN households h ON h.id = hm.household_id WHERE p.id = ?', id);
    if (!p) throw notFound('الشخص غير موجود');
    if (!(canModerate(a) || (p.branch_id && canEditRegistry(a, p.branch_id)))) throw forbidden();
    await setPersonPhoto(c.env, id, p.photo_id, null);
    await audit(c.env, a.userId, 'photo.remove', 'person', id);
    return c.json({ ok: true });
  })
  // ---- announcement image, by its author or the high committee ----
  .put('/announcements/:id/image', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const an = await first<{ author_id: string | null; image_key: string | null }>(c.env, 'SELECT author_id, image_key FROM announcements WHERE id = ? AND deleted_at IS NULL', id);
    if (!an) throw notFound();
    if (an.author_id !== a.userId && a.role !== 'high_committee') throw forbidden();
    const mid = await putMedia(c.env, c.req.raw, 'announcement', id, a.userId);
    await run(c.env, 'UPDATE announcements SET image_key = ? WHERE id = ?', mid, id);
    if (an.image_key) await removeMedia(c.env, [an.image_key]);
    await audit(c.env, a.userId, 'announcement.image', 'announcement', id);
    return c.json({ imageId: mid });
  })
  .delete('/announcements/:id/image', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    const an = await first<{ author_id: string | null; image_key: string | null }>(c.env, 'SELECT author_id, image_key FROM announcements WHERE id = ?', id);
    if (!an) throw notFound();
    if (an.author_id !== a.userId && !canModerate(a)) throw forbidden();
    await run(c.env, 'UPDATE announcements SET image_key = NULL WHERE id = ?', id);
    await removeMedia(c.env, [an.image_key]);
    await audit(c.env, a.userId, 'announcement.image.remove', 'announcement', id);
    return c.json({ ok: true });
  })
  // ---- orphan photo (D49): committees only, encrypted, never cached on the phone. Optional, for any orphan, boy or girl (owner decision 2026-12-05). ----
  .put('/admin/orphans/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditOrphans(a)) throw forbidden();
    const p = await first<{ vital_status: string }>(c.env, 'SELECT vital_status FROM persons WHERE id = ?', id);
    if (!p) throw notFound('الشخص غير موجود');
    if (p.vital_status !== 'alive') throw forbidden();
    const old = await first<{ id: string }>(c.env, `SELECT id FROM media WHERE kind = 'orphan' AND ref_id = ? AND deleted_at IS NULL`, id);
    const mediaId = await putMedia(c.env, c.req.raw, 'orphan', id, a.userId);
    if (old) await removeMedia(c.env, [old.id]);
    await audit(c.env, a.userId, 'orphan.photo.set', 'person', id);
    return c.json({ id: mediaId });
  })
  .delete('/admin/orphans/:id/photo', async (c) => {
    const a = c.get('actor'); const id = c.req.param('id');
    if (!canEditOrphans(a)) throw forbidden();
    const old = await first<{ id: string }>(c.env, `SELECT id FROM media WHERE kind = 'orphan' AND ref_id = ? AND deleted_at IS NULL`, id);
    if (old) { await removeMedia(c.env, [old.id]); await audit(c.env, a.userId, 'orphan.photo.remove', 'person', id); }
    return c.json({ ok: true });
  })
  // ---- moderation: the high committee removes any photo (D11 store rule; the no-women rule for announcements and chat) ----
  .delete('/admin/media/:id', async (c) => {
    const a = c.get('actor');
    if (!canModerate(a)) throw forbidden();
    const m = await first<MediaRow>(c.env, 'SELECT id, kind, ref_id, uploader_id, encrypted FROM media WHERE id = ? AND deleted_at IS NULL', c.req.param('id'));
    if (!m) throw notFound('الصورة غير موجودة');
    if (m.kind === 'avatar' || m.kind === 'memorial') await run(c.env, 'UPDATE persons SET photo_id = NULL WHERE photo_id = ?', m.id);
    if (m.kind === 'announcement') await run(c.env, 'UPDATE announcements SET image_key = NULL WHERE image_key = ?', m.id);
    if (m.kind === 'group') await run(c.env, 'UPDATE conversations SET photo_id = NULL WHERE photo_id = ?', m.id);
    if (m.kind === 'chat' || m.kind === 'voice') await run(c.env, `UPDATE messages SET media_id = NULL, deleted_at = CASE WHEN body = '' THEN ? ELSE deleted_at END WHERE media_id = ?`, new Date().toISOString(), m.id);
    await removeMedia(c.env, [m.id]);
    await audit(c.env, a.userId, 'media.remove', m.kind, m.ref_id, { mediaId: m.id });
    return c.json({ ok: true });
  });
