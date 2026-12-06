// D46: picking, shrinking and uploading photos. The phone re-encodes every image (which drops EXIF, GPS included)
// and the server strips metadata again. Only the system photo picker is used: no camera, no access to the gallery.
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, UploadType } from 'expo-file-system';
import { API_URL, ApiError, refresh } from './api';
import { useSession } from './session';

export type ImageUse = 'avatar' | 'memorial' | 'announcement' | 'chat' | 'aid_doc' | 'orphan';
const LONGEST: Record<ImageUse, number> = { avatar: 512, memorial: 768, announcement: 1280, chat: 1280, aid_doc: 1600, orphan: 768 };
const QUALITY: Record<ImageUse, number> = { avatar: 0.7, memorial: 0.7, announcement: 0.7, chat: 0.65, aid_doc: 0.8, orphan: 0.7 };

export const mediaUrl = (id: string) => `${API_URL}/v1/media/${id}`;

/** Opens the system photo picker and returns a small JPEG on the device, or null if the user cancelled. */
export async function pickImage(use: ImageUse): Promise<string | null> {
  const square = use === 'avatar' || use === 'memorial' || use === 'orphan';
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: square, aspect: square ? [1, 1] : undefined, quality: 1, exif: false });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const max = LONGEST[use];
  const ctx = ImageManipulator.manipulate(a.uri);
  if (Math.max(a.width, a.height) > max) ctx.resize(a.width >= a.height ? { width: max } : { height: max });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: QUALITY[use], format: SaveFormat.JPEG });
  return out.uri;
}

async function send(path: string, uri: string, method: 'PUT' | 'POST', mime = 'image/jpeg'): Promise<{ status: number; body: string }> {
  const headers = { authorization: `Bearer ${useSession.getState().tokens?.accessToken ?? ''}`, 'content-type': mime };
  const url = `${API_URL}/v1${path}`;
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const r = await fetch(url, { method, headers, body: blob });
    return { status: r.status, body: await r.text() };
  }
  const task = new File(uri).createUploadTask(url, { httpMethod: method, uploadType: UploadType.BINARY_CONTENT, headers, mimeType: mime });
  const r = await task.uploadAsync();
  return { status: r.status, body: r.body };
}

/** Uploads a prepared JPEG; refreshes the session once on 401; deletes the temporary file afterwards. */
export async function uploadImage<T>(path: string, uri: string, method: 'PUT' | 'POST' = 'PUT', mime = 'image/jpeg'): Promise<T> {
  try {
    let r: { status: number; body: string };
    try { r = await send(path, uri, method, mime); } catch { throw new ApiError(0, 'offline', 'لا يوجد اتصال بالإنترنت'); }
    if (r.status === 401 && (await refresh())) r = await send(path, uri, method, mime);
    let j: { error?: string; message?: string } & Record<string, unknown> = {};
    try { j = JSON.parse(r.body); } catch { /* not JSON */ }
    if (r.status < 200 || r.status >= 300) throw new ApiError(r.status, j.error ?? 'error', j.message ?? (mime.startsWith('audio') ? 'تعذر إرسال التسجيل، حاول مرة أخرى' : 'تعذر رفع الصورة، حاول مرة أخرى'));
    return j as T;
  } finally {
    if (Platform.OS !== 'web') { try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* cache is cleared by the system */ } }
  }
}
