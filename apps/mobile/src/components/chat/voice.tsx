// D59: voice messages. Recording: AAC in .m4a, mono, 22 kHz, 32 kbit/s (about 240 KB a minute), at most 3 minutes; the
// microphone permission is asked on the first tap only. Playback: the file is downloaded once with the session token into
// the app's cache, then played from there, so a message heard once replays without data.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState, type AudioPlayer, type RecordingOptions } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { VOICE_MAX_SECONDS } from '@abutair/shared';
import { Text } from '../text';
import { Icon } from '../icon';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { refresh } from '@/lib/api';
import { mediaUrl } from '@/lib/media';
import { isRTL } from '@/lib/rtl';
import { toWaveform, waveBars } from '@/lib/waveform';
import { MIN_TOUCH, space } from '@/theme';

export const VOICE_SUPPORTED = Platform.OS !== 'web';

const RECORDING: RecordingOptions = {
  extension: '.m4a', sampleRate: 22050, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true,
  android: { extension: '.m4a', outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { extension: '.m4a', outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.LOW, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: { mimeType: 'audio/webm', bitsPerSecond: 32000 },
};
export const clock = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Recording state for the composer. start() asks for the microphone the first time; stop() returns the file and length. */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(RECORDING);
  const state = useAudioRecorderState(recorder, 250);
  const [denied, setDenied] = useState(false);
  // "active" lasts from start until send or cancel: at the 3-minute limit the recorder stops by itself, and the clip stays ready to send.
  const [active, setActive] = useState(false); const activeRef = useRef(false);
  const mark = (on: boolean) => { activeRef.current = on; setActive(on); if (on) samples.current = []; };
  // D62: loudness every 250 ms while recording, for the waveform.
  const samples = useRef<number[]>([]);
  useEffect(() => { if (active && state.isRecording && typeof state.metering === 'number') samples.current.push(state.metering); }, [active, state.isRecording, state.metering, state.durationMillis]);
  const start = async (): Promise<boolean> => {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { setDenied(true); return false; }
    setDenied(false);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record({ forDuration: VOICE_MAX_SECONDS });
    mark(true);
    return true;
  };
  const stop = async (): Promise<{ uri: string; durationMs: number; wave: string } | null> => {
    const ms = Math.min(VOICE_MAX_SECONDS * 1000, Math.round(recorder.getStatus().durationMillis ?? state.durationMillis ?? 0));
    await recorder.stop().catch(() => {});
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    const wave = toWaveform(samples.current);
    mark(false);
    return recorder.uri ? { uri: recorder.uri, durationMs: ms, wave } : null;
  };
  const cancel = async () => {
    mark(false);
    await recorder.stop().catch(() => {});
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (recorder.uri) { try { new File(recorder.uri).delete(); } catch { /* cache */ } }
  };
  // The microphone never stays on behind the person's back: leaving the chat or the app discards the recording.
  const cancelRef = useRef(cancel); useEffect(() => { cancelRef.current = cancel; });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active' && activeRef.current) cancelRef.current(); });
    return () => { sub.remove(); if (activeRef.current) cancelRef.current(); };
  }, []);
  const seconds = Math.min(VOICE_MAX_SECONDS, (state.durationMillis ?? 0) / 1000);
  return { recording: active, atLimit: active && !state.isRecording && seconds > 1, seconds, denied, start, stop, cancel };
}

/** Only one voice message plays at a time. */
let playing: AudioPlayer | null = null;

async function download(id: string): Promise<string> {
  const dir = new Directory(Paths.cache, 'voice'); if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, `${id}.m4a`);
  if (file.exists && (file.size ?? 0) > 0) return file.uri;
  const get = () => File.downloadFileAsync(mediaUrl(id), file, { headers: { authorization: `Bearer ${useSession.getState().tokens?.accessToken ?? ''}` }, idempotent: true });
  try { return (await get()).uri; }
  catch (e) { if (String(e).includes('401') && (await refresh())) return (await get()).uri; throw e; }
}

/** colors (D75): the chat style's play button and wave, [background, foreground] and [played, not played]; text is the time's color. */
export type VoiceColors = { play: [string, string]; wave: [string, string]; text: string };
export function VoiceBubble({ id, durationMs, waveform, mine, colors }: { id: string; durationMs: number | null | undefined; waveform?: string | null; mine: boolean; colors?: VoiceColors }) {
  const { c } = useTheme();
  const [uri, setUri] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const player = useAudioPlayer(uri ? { uri } : null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const wantPlay = useRef(false);
  useEffect(() => { if (uri && status.isLoaded && wantPlay.current) { wantPlay.current = false; playing?.pause(); playing = player; player.play(); } }, [uri, status.isLoaded, player]);
  useEffect(() => { if (status.didJustFinish) { player.pause(); player.seekTo(0); } }, [status.didJustFinish, player]);
  const total = status.duration > 0 ? status.duration : (durationMs ?? 0) / 1000;
  const progress = total > 0 ? Math.min(1, status.currentTime / total) : 0;
  const fg = colors?.wave[0] ?? (mine ? c.onPrimaryContainer : c.text);
  const rest = colors?.wave[1] ?? (mine ? 'rgba(0,0,0,0.18)' : c.border);
  const playBg = colors?.play[0] ?? (mine ? c.primary : c.primaryContainer); const playFg = colors?.play[1] ?? (mine ? c.onPrimary : c.onPrimaryContainer);
  const bars = waveBars(waveform); const [width, setWidth] = useState(0);
  // Tap on the bars to jump there. The bars run from the reading start, so in RTL the start is on the right.
  const seek = (x: number) => {
    if (!uri || !status.isLoaded || !width || !total) { toggle(); return; }
    const f = Math.max(0, Math.min(1, x / width)); player.seekTo((isRTL() ? 1 - f : f) * total);
  };
  const toggle = async () => {
    setFailed(false);
    if (status.playing) { player.pause(); return; }
    if (uri) { playing?.pause(); playing = player; player.play(); return; }
    setBusy(true);
    try { wantPlay.current = true; setUri(await download(id)); } catch { wantPlay.current = false; setFailed(true); } finally { setBusy(false); }
  };
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'إيقاف الرسالة الصوتية' : `تشغيل رسالة صوتية مدتها ${clock(total)}`} onPress={toggle}
        style={[styles.play, { backgroundColor: playBg }]} testID="voice-play">
        {busy ? <ActivityIndicator color={playFg} /> : <Icon name={failed ? 'retry' : status.playing ? 'pause' : 'play'} size={20} color={playFg} />}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <Pressable accessible={false} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} onPress={(e) => seek(e.nativeEvent.locationX)} style={styles.wave} testID="voice-wave">
          {bars.map((h, i) => (
            <View key={i} style={[styles.bar, { height: Math.max(3, h * 26), backgroundColor: (i + 0.5) / bars.length <= progress ? fg : rest }]} />
          ))}
        </Pressable>
        <Text variant="caption" style={{ color: colors?.text ?? fg }}>{failed ? 'تعذر التحميل، اضغط للمحاولة' : status.playing || status.currentTime > 0 ? `${clock(status.currentTime)} / ${clock(total)}` : clock(total)}</Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 200, paddingVertical: 2 },
  play: { width: MIN_TOUCH - 4, height: MIN_TOUCH - 4, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 30 },
  bar: { flex: 1, borderRadius: 2, minWidth: 2 },
});
