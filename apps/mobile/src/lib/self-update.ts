// In-app update for the APK installed from GitHub Releases (DESIGN D45).
// On only in builds made with EXPO_PUBLIC_SELF_UPDATE_URL (the GitHub release build), and only on
// Android. A Google Play build must be made without it: Play forbids self-updating.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { Directory, File, Paths } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import type { DownloadResumable } from 'expo-file-system/legacy';
import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import { apkName, dueForCheck, offerFor, parseManifest, partName, sweepNames, type UpdateOffer } from './self-update-core';

const UPDATE_URL = process.env.EXPO_PUBLIC_SELF_UPDATE_URL ?? '';
export const selfUpdateEnabled = Platform.OS === 'android' && UPDATE_URL.startsWith('https://');
const LAST_CHECK = 'selfUpdate.lastCheck';
const RESUME_PREFIX = 'selfUpdate.resume.';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

type Phase = 'idle' | 'available' | 'downloading' | 'paused' | 'ready' | 'error';
type State = {
  phase: Phase;
  offer: UpdateOffer | null;
  progress: number; // 0..1
  error: string | null;
  dismissed: boolean;
};
export const useSelfUpdate = create<State>(() => ({ phase: 'idle', offer: null, progress: 0, error: null, dismissed: false }));
const set = useSelfUpdate.setState;
let task: DownloadResumable | null = null;
// Bumped by cancel: a download call that settles after a cancel must not report an error.
let generation = 0;

const installedCode = (): number | null => {
  const n = Number(Application.nativeBuildVersion);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const dir = () => new Directory(Paths.cache, 'updates');

function verified(file: File, size: number, md5: string): boolean {
  try { return file.exists && file.size === size && file.md5 === md5; } catch { return false; }
}

// Launch: remove installed, stale and partial APKs to give the space back.
function sweep() {
  const d = dir();
  if (!d.exists) return;
  const entries = d.list();
  const doomed = new Set(sweepNames(entries.map((e) => e.name), installedCode()));
  for (const e of entries) if (doomed.has(e.name)) { try { e.delete(); } catch { /* next launch */ } }
}

export type CheckResult = 'off' | 'busy' | 'skipped' | 'offline' | 'latest' | 'available';

export async function checkForUpdate(force = false): Promise<CheckResult> {
  if (!selfUpdateEnabled) return 'off';
  if (task) return 'busy';
  const now = Date.now();
  const last = Number(await AsyncStorage.getItem(LAST_CHECK)) || null;
  if (!force && !dueForCheck(last, now)) return 'skipped';
  let raw: unknown;
  try {
    const r = await fetch(UPDATE_URL, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (!r.ok) return 'offline';
    raw = await r.json();
  } catch { return 'offline'; } // offline: try again next time
  await AsyncStorage.setItem(LAST_CHECK, String(now));
  const offer = offerFor(parseManifest(raw), installedCode());
  if (!offer) { set({ phase: 'idle', offer: null }); return 'latest'; }
  const m = offer.manifest;
  const ready = verified(new File(dir(), apkName(m.versionCode)), m.size, m.md5);
  set({ offer, phase: ready ? 'ready' : 'available', progress: ready ? 1 : 0, error: null });
  return 'available';
}

/** The account screen's button: checks now and shows the update card again even after "لاحقًا". */
export async function checkForUpdateNow(): Promise<CheckResult> {
  const r = await checkForUpdate(true);
  if (r === 'available' || r === 'busy') set({ dismissed: false });
  return r;
}

export async function startDownload() {
  const offer = useSelfUpdate.getState().offer;
  if (!offer || task) return;
  const m = offer.manifest;
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const part = new File(d, partName(m.versionCode));
  const key = `${RESUME_PREFIX}${m.versionCode}`;
  const saved = await AsyncStorage.getItem(key);
  const state = saved ? JSON.parse(saved) as LegacyFileSystem.DownloadPauseState : null;
  const canResume = !!state && state.url === m.apkUrl && state.fileUri === part.uri && !!state.resumeData && part.exists;
  set({ phase: 'downloading', progress: part.exists ? Math.min(1, part.size / m.size) : 0, error: null });
  task = LegacyFileSystem.createDownloadResumable(m.apkUrl, part.uri, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
    const total = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : m.size;
    set({ progress: Math.min(1, totalBytesWritten / total) });
  }, canResume ? state!.resumeData : undefined);
  await run(() => canResume ? task!.resumeAsync() : task!.downloadAsync(), key);
}

export async function pauseDownload() {
  if (!task) return;
  const m = useSelfUpdate.getState().offer?.manifest;
  if (m) await AsyncStorage.setItem(`${RESUME_PREFIX}${m.versionCode}`, JSON.stringify(await task.pauseAsync()));
  set({ phase: 'paused' });
}

export async function resumeDownload() {
  if (!task) return startDownload();
  set({ phase: 'downloading', error: null });
  const code = useSelfUpdate.getState().offer?.manifest.versionCode;
  if (code === undefined) return;
  await run(() => task!.resumeAsync(), `${RESUME_PREFIX}${code}`);
}

async function run(step: () => Promise<LegacyFileSystem.FileSystemDownloadResult | undefined>, resumeKey: string) {
  const m = useSelfUpdate.getState().offer!.manifest;
  const gen = generation;
  try {
    const result = await step();
    if (gen !== generation) return; // cancelled meanwhile
    if (!result) return; // cancelled
    task = null;
    const file = new File(result.uri);
    await AsyncStorage.removeItem(resumeKey);
    if (!verified(file, m.size, m.md5)) {
      try { file.delete(); } catch { /* swept next launch */ }
      set({ phase: 'error', error: 'وصل الملف ناقصًا أو تالفًا. حاول مرة أخرى.' });
      return;
    }
    // A re-run of the same workflow run gives the same versionCode with different bytes: replace.
    const target = new File(dir(), apkName(m.versionCode));
    if (target.exists) target.delete();
    file.rename(apkName(m.versionCode));
    set({ phase: 'ready', progress: 1 });
  } catch {
    if (gen !== generation) return; // the cancel caused this
    // Keep the partial file and native resume data. A retry can continue from here.
    try { await AsyncStorage.setItem(resumeKey, JSON.stringify(task!.savable())); } catch { /* retry can still start fresh */ }
    task = null;
    set({ phase: 'error', error: 'انقطع التحميل. تأكد من الاتصال وحاول مرة أخرى.' });
  }
}

export async function cancelDownload() {
  generation += 1;
  await task?.cancelAsync().catch(() => {});
  task = null;
  const m = useSelfUpdate.getState().offer?.manifest;
  if (m) {
    await AsyncStorage.removeItem(`${RESUME_PREFIX}${m.versionCode}`);
    const p = new File(dir(), partName(m.versionCode)); try { if (p.exists) p.delete(); } catch { /* swept */ }
  }
  set({ phase: 'available', progress: 0 });
}

// Hands the APK to Android's installer. Android asks the user to allow installs from this app the
// first time (the permission is asked at the moment it is needed), and refuses any APK not signed
// with the same key as the installed app. The app is closed by the install; the next launch
// deletes the APK (sweep).
export async function installUpdate() {
  const m = useSelfUpdate.getState().offer?.manifest;
  if (!m) return;
  const file = new File(dir(), apkName(m.versionCode));
  if (!verified(file, m.size, m.md5)) { try { if (file.exists) file.delete(); } catch { /* swept */ } set({ phase: 'available', progress: 0 }); return; }
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: file.contentUri,
      type: 'application/vnd.android.package-archive',
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
  } catch {
    set({ error: 'تعذر فتح شاشة التثبيت.' });
  }
}

export const dismissUpdate = () => set({ dismissed: true });

let started = false;
export function initSelfUpdate() {
  if (!selfUpdateEnabled || started) return;
  started = true;
  try { sweep(); } catch { /* never block launch */ }
  checkForUpdate(true).catch(() => {}); // every launch
  AppState.addEventListener('change', (s) => { if (s === 'active') checkForUpdate().catch(() => {}); });
}
