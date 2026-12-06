// Pure parts of the self-update (DESIGN D45): no native imports, so jest tests them directly.
import { z } from 'zod';

// update.json, written by the release workflow next to the APK on the GitHub Release.
export const manifestSchema = z.object({
  versionCode: z.number().int().positive(),
  versionName: z.string().regex(/^\d+\.\d+\.\d+$/),
  apkUrl: z.url({ protocol: /^https$/ }),
  size: z.number().int().positive(),
  md5: z.string().regex(/^[0-9a-f]{32}$/),
  // Builds below this must update before use (security fixes). 0 = never forced.
  minVersionCode: z.number().int().nonnegative().default(0),
});
export type UpdateManifest = z.infer<typeof manifestSchema>;

export const parseManifest = (raw: unknown): UpdateManifest | null => {
  const r = manifestSchema.safeParse(raw);
  return r.success ? r.data : null;
};

export type UpdateOffer = { manifest: UpdateManifest; forced: boolean };

// Integer versionCode only: version names are for people, codes always rise (1000 + run number).
export function offerFor(manifest: UpdateManifest | null, installedCode: number | null): UpdateOffer | null {
  if (!manifest || installedCode === null || !Number.isFinite(installedCode)) return null;
  if (manifest.versionCode <= installedCode) return null;
  return { manifest, forced: installedCode < manifest.minVersionCode };
}

export const apkName = (code: number) => `abutair-${code}.apk`;
export const partName = (code: number) => `abutair-${code}.apk.part`;

// Names in the updates folder to delete at launch: anything not ours, every partial download
// (the process may have been killed mid-way), and every APK not newer than the installed build
// (the install finished, or it is stale). A newer complete APK is kept so a cancelled install
// does not cost a second download.
export function sweepNames(names: string[], installedCode: number | null): string[] {
  return names.filter((n) => {
    const m = /^abutair-(\d+)\.apk$/.exec(n);
    if (!m) return true;
    return installedCode === null || Number(m[1]) <= installedCode;
  });
}

export const formatSize = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} م.ب`;

// Every launch checks (owner request 2026-12-06: a release was not seen for hours); a return to the
// foreground checks at most once an hour. The file is a few hundred bytes.
export const CHECK_EVERY_MS = 3600_000;
export const dueForCheck = (lastCheck: number | null, now: number) => lastCheck === null || now - lastCheck >= CHECK_EVERY_MS || now < lastCheck;
