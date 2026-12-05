import { parseManifest, offerFor, sweepNames, dueForCheck, CHECK_EVERY_MS, apkName } from '@/lib/self-update-core';

const good = { versionCode: 1012, versionName: '1.2.0', apkUrl: 'https://github.com/o/r/releases/download/v1.2.0/abutair-1.2.0.apk', size: 52_000_000, md5: 'a'.repeat(32) };

describe('self-update manifest', () => {
  it('accepts a well-formed manifest and defaults minVersionCode to 0', () => {
    expect(parseManifest(good)).toEqual({ ...good, minVersionCode: 0 });
  });
  it('rejects http links, bad hashes and missing fields', () => {
    expect(parseManifest({ ...good, apkUrl: 'http://x.test/a.apk' })).toBeNull();
    expect(parseManifest({ ...good, md5: 'nothex' })).toBeNull();
    expect(parseManifest({ ...good, versionCode: undefined })).toBeNull();
    expect(parseManifest('<html>')).toBeNull();
  });
});

describe('offerFor', () => {
  const m = parseManifest({ ...good, minVersionCode: 1005 })!;
  it('offers only a higher versionCode', () => {
    expect(offerFor(m, 1012)).toBeNull();
    expect(offerFor(m, 1013)).toBeNull();
    expect(offerFor(m, 1011)).toEqual({ manifest: m, forced: false });
  });
  it('forces the update below minVersionCode', () => {
    expect(offerFor(m, 1004)?.forced).toBe(true);
  });
  it('offers nothing without a known installed build', () => {
    expect(offerFor(m, null)).toBeNull();
    expect(offerFor(null, 1000)).toBeNull();
  });
});

describe('sweepNames', () => {
  it('deletes installed or older APKs, partial downloads and foreign files; keeps a newer APK', () => {
    const names = [apkName(1010), apkName(1012), apkName(1015), 'abutair-1016.apk.part', 'other.txt'];
    expect(sweepNames(names, 1012).sort()).toEqual([apkName(1010), apkName(1012), 'abutair-1016.apk.part', 'other.txt'].sort());
  });
  it('deletes everything when the installed build is unknown', () => {
    expect(sweepNames([apkName(1015)], null)).toEqual([apkName(1015)]);
  });
});

describe('dueForCheck', () => {
  it('checks at most every 6 hours, and again if the clock went backwards', () => {
    expect(dueForCheck(null, 1)).toBe(true);
    expect(dueForCheck(1000, 1000 + CHECK_EVERY_MS - 1)).toBe(false);
    expect(dueForCheck(1000, 1000 + CHECK_EVERY_MS)).toBe(true);
    expect(dueForCheck(5000, 1000)).toBe(true);
  });
});
