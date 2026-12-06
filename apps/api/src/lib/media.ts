// D46: photos and documents in a private R2 bucket. Only JPEG is accepted, metadata (EXIF with GPS, XMP, IPTC,
// comments) is removed on the server even though the phone already re-encodes, and every read is authorised by the API.
import type { Env } from '../env';
import { ApiError, uid, nowIso } from './http';
import { all, run } from './db';
import { decryptBytes, encryptBytes } from './crypto';

export type MediaKind = 'avatar' | 'memorial' | 'announcement' | 'chat' | 'aid_doc' | 'orphan' | 'voice' | 'group';
export const MEDIA_LIMIT: Record<MediaKind, number> = { avatar: 400_000, memorial: 400_000, announcement: 900_000, chat: 900_000, aid_doc: 1_600_000, orphan: 400_000, voice: 1_200_000, group: 400_000 };
export const AID_DOCS_MAX = 3;

export function requirePhotos(env: Env): R2Bucket {
  if (!env.MEDIA) throw new ApiError(503, 'photos_off', 'الصور غير مفعّلة بعد');
  return env.MEDIA;
}

/** Reads the request body, refusing more than `max` bytes without buffering the rest. */
export async function readCapped(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > max) throw tooBig(max);
  if (!req.body) throw new ApiError(400, 'no_image', 'لم تصل الصورة');
  const reader = req.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await reader.cancel().catch(() => {}); throw tooBig(max); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}
const tooBig = (max: number) => new ApiError(413, 'too_large', `الملف أكبر من ${Math.round(max / 1000)} كيلوبايت`);

/** Keeps only what decoding needs: drops APP1 (EXIF, XMP), APP2–APP13 and APP15 (ICC, IPTC, vendor data) and comments.
 * APP0 (JFIF) and APP14 (Adobe colour transform) stay. Throws on anything that is not a well-formed baseline/progressive JPEG. */
export function stripJpegMetadata(src: Uint8Array): Uint8Array {
  const bad = () => new ApiError(415, 'not_jpeg', 'الملف ليس صورة JPEG صالحة');
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) throw bad();
  const keep: Uint8Array[] = [src.subarray(0, 2)];
  let i = 2;
  while (i < src.length) {
    if (src[i] !== 0xff) throw bad();
    let marker = src[i + 1];
    while (marker === 0xff) { i += 1; marker = src[i + 1]; } // fill bytes
    if (marker === undefined) throw bad();
    if (marker === 0xd9) { keep.push(src.subarray(i, i + 2)); break; } // EOI without image data
    if (marker >= 0xd0 && marker <= 0xd7) throw bad(); // RST outside scan
    if (i + 4 > src.length) throw bad();
    const len = (src[i + 2] << 8) | src[i + 3];
    if (len < 2 || i + 2 + len > src.length) throw bad();
    const drop = (marker >= 0xe1 && marker <= 0xed) || marker === 0xef || marker === 0xfe;
    if (marker === 0xda) { keep.push(src.subarray(i)); i = src.length; break; } // start of scan: the rest is image data
    if (!drop) keep.push(src.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  const total = keep.reduce((s, p) => s + p.byteLength, 0);
  const out = new Uint8Array(total); let o = 0;
  for (const p of keep) { out.set(p, o); o += p.byteLength; }
  return out;
}

/** Validates, strips, optionally encrypts and stores. Returns the media id. R2 first, then D1; a failed D1 insert deletes the object. */
export async function putMedia(env: Env, req: Request, kind: MediaKind, refId: string, uploaderId: string | null): Promise<string> {
  const bucket = requirePhotos(env);
  const clean = stripJpegMetadata(await readCapped(req, MEDIA_LIMIT[kind]));
  // Aid documents and orphan photos (D49) are encrypted at rest.
  const encrypted = kind === 'aid_doc' || kind === 'orphan';
  const stored = encrypted ? await encryptBytes(clean, env.ID_ENC_KEY) : clean;
  const id = uid();
  await bucket.put(id, stored, { httpMetadata: { contentType: encrypted ? 'application/octet-stream' : 'image/jpeg' } });
  try {
    await run(env, 'INSERT INTO media (id, kind, ref_id, uploader_id, bytes, encrypted) VALUES (?,?,?,?,?,?)', id, kind, refId, uploaderId, clean.byteLength, encrypted ? 1 : 0);
  } catch (e) { await bucket.delete(id).catch(() => {}); throw e; }
  return id;
}

/** D59: a voice message, AAC in an MP4 container (.m4a), as the app records it. Only the container type is checked:
 * the box header must say `ftyp` with an MP4/M4A brand. 3 minutes at the app's 32 kbit/s is about 0.75 MB; the cap is 1.2 MB. */
export function checkM4a(src: Uint8Array) {
  const bad = () => new ApiError(415, 'not_audio', 'الملف ليس تسجيلًا صوتيًا صالحًا');
  if (src.length < 64) throw bad();
  const box = String.fromCharCode(...src.subarray(4, 8)); const brand = String.fromCharCode(...src.subarray(8, 12));
  if (box !== 'ftyp' || !['M4A ', 'mp42', 'isom', 'mp41', 'iso2', 'dash', '3gp4', '3gp5', 'MSNV'].includes(brand)) throw bad();
}
export async function putVoice(env: Env, req: Request, refId: string, uploaderId: string): Promise<string> {
  const bucket = requirePhotos(env);
  const bytes = await readCapped(req, MEDIA_LIMIT.voice);
  checkM4a(bytes);
  const id = uid();
  await bucket.put(id, bytes, { httpMetadata: { contentType: 'audio/mp4' } });
  try { await run(env, `INSERT INTO media (id, kind, ref_id, uploader_id, bytes, encrypted) VALUES (?, 'voice', ?, ?, ?, 0)`, id, refId, uploaderId, bytes.byteLength); }
  catch (e) { await bucket.delete(id).catch(() => {}); throw e; }
  return id;
}

/** Marks rows deleted, then removes the objects. An R2 failure leaves a deleted row whose object nobody can read. */
export async function removeMedia(env: Env, ids: (string | null | undefined)[]) {
  const list = ids.filter((x): x is string => !!x);
  if (!list.length) return;
  // D1 allows 100 bound parameters per query; R2 deletes up to 1000 keys per call.
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    await run(env, `UPDATE media SET deleted_at = ? WHERE deleted_at IS NULL AND id IN (${part.map(() => '?').join(',')})`, nowIso(), ...part);
    if (env.MEDIA) await env.MEDIA.delete(part).catch(() => {});
  }
}

export async function mediaIdsWhere(env: Env, sql: string, ...params: unknown[]): Promise<string[]> {
  return (await all<{ id: string }>(env, `SELECT id FROM media WHERE deleted_at IS NULL AND ${sql}`, ...params)).map((r) => r.id);
}

export async function readMedia(env: Env, id: string, encrypted: boolean): Promise<Uint8Array | null> {
  const bucket = requirePhotos(env);
  const obj = await bucket.get(id);
  if (!obj) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  return encrypted ? decryptBytes(bytes, env.ID_ENC_KEY) : bytes;
}
