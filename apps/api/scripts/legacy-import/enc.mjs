// D51: same format as apps/api/src/lib/crypto.ts encryptField: base64(iv[12] || AES-256-GCM ciphertext).
// Uses only Web Crypto, so it runs in Node (the import job) and in the Workers test runtime alike.
const b64 = (u) => btoa(Array.from(u, (c) => String.fromCharCode(c)).join(''));
export async function makeEnc(keyB64) {
  const raw = Uint8Array.from(atob(keyB64), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error('ID_ENC_KEY must be 32 bytes base64');
  const key = await globalThis.crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  return async (plain) => {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  };
}
