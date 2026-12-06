import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, TextInput, Pressable, Platform, StyleSheet, Alert } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { CHAT_EDIT_MINUTES, type ChatEvent, type Conversation, type ConversationMeta, type Message } from '@abutair/shared';
import { Text } from '@/components/text';
import type { InputRef } from '@/components/field';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui';
import { ConversationAvatar } from '@/components/chat/conv-avatar';
import { KeyboardBox, OfflineBanner } from '@/components/screen';
import { RemoteImage } from '@/components/remote-image';
import { ImageViewer } from '@/components/image-viewer';
import { ActionSheet, type SheetAction } from '@/components/chat/action-sheet';
import { ChatPattern } from '@/components/chat/pattern';
import { SwipeToReply } from '@/components/chat/swipe-reply';
import { VOICE_SUPPORTED, VoiceBubble, clock, useVoiceRecorder } from '@/components/chat/voice';
import { pickImage, uploadImage } from '@/lib/media';
import { useOnline } from '@/lib/net';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { toast } from '@/components/toast';
import { api, API_URL, errorMessage } from '@/lib/api';
import { useShallow } from 'zustand/react/shallow';
import { useOutbox, newClientId, flush } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { formatDate, formatTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { font, radius, space, type as t, MIN_TOUCH } from '@/theme';

type Row = Message & { pending?: boolean; failed?: string };
const PHOTO_RULE_SEEN = 'abutair.chatPhotoRule.v1';
const GROUP_MS = 5 * 60_000;
const canStillEdit = (iso: string) => Date.now() - Date.parse(iso) < CHAT_EDIT_MINUTES * 60_000;
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Gaza' }).format(new Date(iso));
function dayLabel(iso: string) {
  const k = dayKey(iso); const now = Date.now();
  if (k === dayKey(new Date(now).toISOString())) return 'اليوم';
  if (k === dayKey(new Date(now - 86_400_000).toISOString())) return 'أمس';
  return formatDate(iso);
}
const preview = (m: Pick<Message, 'kind' | 'body'>) => (m.kind === 'voice' ? 'رسالة صوتية' : m.kind === 'image' ? (m.body ? `صورة: ${m.body}` : 'صورة') : m.body);

/** Live updates over a WebSocket to the conversation's Durable Object; falls back to polling when the socket drops. */
function useLive(id: string, onEvent: (e: ChatEvent) => void) {
  const token = useSession((s) => s.tokens?.accessToken);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!token || Platform.OS === 'web') return;
    let ws: WebSocket | null = null; let stop = false; let retry: ReturnType<typeof setTimeout>; let ping: ReturnType<typeof setInterval>;
    const connect = () => {
      ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/v1/conversations/${id}/live`, ['bearer', token]);
      ws.onopen = () => { setLive(true); ping = setInterval(() => ws?.send('ping'), 25_000); };
      ws.onmessage = (e) => { try { onEvent(JSON.parse(String(e.data))); } catch { /* pong */ } };
      ws.onclose = () => { setLive(false); clearInterval(ping); if (!stop) retry = setTimeout(connect, 5000); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => { stop = true; clearTimeout(retry); clearInterval(ping); ws?.close(); };
  }, [id, token, onEvent]);
  return live;
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { c } = useTheme(); const { me } = useMe(); const qc = useQueryClient(); const insets = useSafeAreaInsets();
  const [text, setText] = useState(''); const inputRef = useRef<InputRef>(null);
  const [mode, setMode] = useState<{ kind: 'reply' | 'edit'; msg: Row } | null>(null);
  const [sheet, setSheet] = useState<{ msg: Row; actions: SheetAction[] } | null>(null);
  const sheetFor = sheet?.msg ?? null;
  const [searching, setSearching] = useState(false); const [query, setQuery] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const h = setTimeout(() => setDebounced(query.trim()), 400); return () => clearTimeout(h); }, [query]);
  const conv = qc.getQueryData<Conversation[]>(['conversations'])?.find((x) => x.id === id);
  const key = useMemo(() => ['messages', id], [id]);
  const metaQ = useQuery({ queryKey: ['chat-meta', id], queryFn: () => api<ConversationMeta>(`/conversations/${id}/meta`) });
  const meta = metaQ.data;
  const q = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api<Message[]>(`/conversations/${id}/messages${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '', getNextPageParam: (last) => (last.length === 50 ? last[last.length - 1].createdAt : undefined),
  });
  const results = useQuery({ queryKey: ['chat-search', id, debounced], queryFn: () => api<Message[]>(`/conversations/${id}/search?q=${encodeURIComponent(debounced)}`), enabled: searching && debounced.length >= 2 });

  const add = useCallback((m: Message) => qc.setQueryData<InfiniteData<Message[]>>(key, (old) => {
    if (!old || old.pages.some((p) => p.some((x) => x.id === m.id))) return old;
    return { ...old, pages: [[m, ...old.pages[0]], ...old.pages.slice(1)] };
  }), [qc, key]);
  const replace = useCallback((m: Message, keepReactions = false) => qc.setQueryData<InfiniteData<Message[]>>(key, (old) => old && ({ ...old, pages: old.pages.map((p) => p.map((x) => (x.id === m.id ? { ...x, ...m, reactions: keepReactions ? x.reactions : m.reactions } : x))) })), [qc, key]);
  const drop = useCallback((mid: string) => qc.setQueryData<InfiniteData<Message[]>>(key, (old) => old && ({ ...old, pages: old.pages.map((p) => p.filter((x) => x.id !== mid)) })), [qc, key]);
  const onEvent = useCallback((e: ChatEvent) => {
    if (e.type === 'message') add(e.message);
    else if (e.type === 'edit') replace(e.message, true);
    else if (e.type === 'delete') { drop(e.id); qc.invalidateQueries({ queryKey: ['chat-meta', id] }); }
    else if (e.type === 'reactions') api<Message>(`/messages/${e.id}`).then((m) => replace(m)).catch(() => {});
    else if (e.type === 'pin' || e.type === 'read') qc.invalidateQueries({ queryKey: ['chat-meta', id] });
  }, [add, replace, drop, qc, id]);
  const live = useLive(id, onEvent);
  useQuery({ queryKey: ['poll', id], queryFn: async () => { await Promise.all([q.refetch(), metaQ.refetch()]); return 1; }, refetchInterval: live ? false : 10_000, enabled: !live && !!q.data });
  const latestId = q.data?.pages[0]?.[0]?.id;
  useEffect(() => { api(`/conversations/${id}/read`, { body: {} }).then(() => qc.invalidateQueries({ queryKey: ['conversations'] })).catch(() => {}); }, [id, latestId, qc]);
  const outbox = useOutbox(useShallow((s) => s.items.filter((i) => i.conversationId === id)));
  const rows: Row[] = useMemo(() => {
    const server = q.data?.pages.flat() ?? [];
    const sent = new Set(server.map((m) => m.clientId));
    const byId = new Map(server.map((m) => [m.id, m]));
    const pend: Row[] = outbox.filter((o) => !sent.has(String(o.body.clientId))).map((o) => {
      const r = o.body.replyToId ? byId.get(String(o.body.replyToId)) : undefined;
      return { id: o.id, conversationId: id, senderId: me?.id ?? '', senderName: me?.fullName ?? '', body: String(o.body.body), createdAt: o.createdAt, clientId: String(o.body.clientId), kind: 'text',
        replyTo: r ? { id: r.id, senderName: r.senderName, body: preview(r), kind: r.kind ?? 'text' } : null, pending: !o.failed, failed: o.failed };
    });
    return [...pend.reverse(), ...server];
  }, [q.data, outbox, id, me]);

  // D62: tapping a quote scrolls to the original and lights it up; older pages load first if needed (up to 5).
  const listRef = useRef<FlashListRef<Row>>(null);
  const [lit, setLit] = useState<string | null>(null);
  const jumpTo = async (target: string) => {
    let idx = rows.findIndex((r) => r.id === target);
    for (let i = 0; idx < 0 && i < 5 && q.hasNextPage; i++) {
      const res = await q.fetchNextPage();
      idx = (res.data?.pages.flat() ?? []).findIndex((r) => r.id === target);
      if (idx >= 0) idx += rows.length - (q.data?.pages.flat().length ?? 0);
    }
    if (idx < 0) { toast('الرسالة الأصلية لم تعد موجودة أو أقدم بكثير'); return; }
    requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 }));
    setLit(target); setTimeout(() => setLit((x) => (x === target ? null : x)), 1600);
  };
  // D63: away from the newest messages, a button brings you back and counts what arrived meanwhile.
  const [anchor, setAnchor] = useState<string | null>(null);
  const newer = anchor ? Math.max(0, rows.findIndex((r) => r.id === anchor)) : 0;
  // D64: the group picture, changed by whoever created the group or the high committee.
  const [photoSheet, setPhotoSheet] = useState(false);
  const afterPhoto = () => { metaQ.refetch(); qc.invalidateQueries({ queryKey: ['conversations'] }); };
  const changeGroupPhoto = async () => {
    const ok = await new Promise<boolean>((resolve) => Alert.alert('صورة المجموعة', 'لا تضع صور النساء ولا الأطفال. يراها أعضاء المجموعة فقط، ويمكن الإبلاغ عنها.', [{ text: 'إلغاء', style: 'cancel', onPress: () => resolve(false) }, { text: 'اختيار صورة', onPress: () => resolve(true) }]));
    if (!ok) return;
    const uri = await pickImage('avatar'); if (!uri) return;
    try { await uploadImage(`/conversations/${id}/photo`, uri); afterPhoto(); toast('تم تحديث صورة المجموعة', { tone: 'ok' }); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  const removeGroupPhoto = () => api(`/conversations/${id}/photo`, { method: 'DELETE' }).then(() => { afterPhoto(); toast('أُزيلت صورة المجموعة'); }).catch((e) => toast(errorMessage(e), { tone: 'error' }));
  const startReply = (m: Row) => { setMode({ kind: 'reply', msg: m }); inputRef.current?.focus(); };
  const startEdit = (m: Row) => { setMode({ kind: 'edit', msg: m }); setText(m.body); inputRef.current?.focus(); };
  const cancelMode = () => { if (mode?.kind === 'edit') setText(''); setMode(null); };
  const [editing, setEditing] = useState(false);
  const send = async () => {
    const body = text.trim(); if (!body) return;
    if (mode?.kind === 'edit') {
      setEditing(true);
      try { replace(await api<Message>(`/messages/${mode.msg.id}`, { method: 'PATCH', body: { body } }), true); setText(''); setMode(null); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setEditing(false); }
      return;
    }
    const clientId = newClientId();
    useOutbox.getState().add({ id: clientId, kind: 'message', path: `/conversations/${id}/messages`, body: { body, clientId, ...(mode?.kind === 'reply' ? { replyToId: mode.msg.id } : {}) }, conversationId: id, createdAt: new Date().toISOString() });
    setText(''); setMode(null); flush();
  };
  // D46: photos go straight to the server (the offline outbox carries text only), so they need a connection.
  const online = useOnline(); const [sendingFile, setSendingFile] = useState(false); const [viewing, setViewing] = useState<string | null>(null);
  const sendPhoto = async () => {
    // The rule is shown once, before the first photo (it cannot be checked by software).
    if (!(await AsyncStorage.getItem(PHOTO_RULE_SEEN))) {
      const ok = await new Promise<boolean>((resolve) => Alert.alert('قبل إرسال الصور', 'لا تُرسل صور النساء ولا الأطفال. أي صورة مخالفة يُبلَّغ عنها وتُحذف.', [{ text: 'إلغاء', style: 'cancel', onPress: () => resolve(false) }, { text: 'فهمت', onPress: () => resolve(true) }]));
      if (!ok) return;
      await AsyncStorage.setItem(PHOTO_RULE_SEEN, '1');
    }
    const uri = await pickImage('chat'); if (!uri) return;
    setSendingFile(true);
    // What is typed in the box goes with the photo as its caption, and the box is cleared only once it is sent.
    const caption = text.trim().slice(0, 1000);
    try {
      add(await uploadImage<Message>(`/conversations/${id}/images?${new URLSearchParams({ clientId: newClientId(), ...(caption ? { caption } : {}) })}`, uri, 'POST'));
      if (caption) setText('');
      qc.invalidateQueries({ queryKey: ['conversations'] });
    }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setSendingFile(false); }
  };
  const voice = useVoiceRecorder();
  const startVoice = async () => {
    if (!online) return toast('الرسائل الصوتية تحتاج اتصالًا بالإنترنت', { tone: 'error' });
    const ok = await voice.start().catch(() => false);
    if (!ok) toast('اسمح للتطبيق باستخدام الميكروفون من إعدادات الجهاز لإرسال رسالة صوتية', { tone: 'error' });
  };
  const sendVoice = async () => {
    const rec = await voice.stop(); if (!rec) return;
    if (rec.durationMs < 800) return toast('التسجيل قصير جدًا', { tone: 'error' });
    setSendingFile(true);
    try { add(await uploadImage<Message>(`/conversations/${id}/voice?${new URLSearchParams({ clientId: newClientId(), durationMs: String(rec.durationMs), ...(rec.wave ? { wave: rec.wave } : {}) })}`, rec.uri, 'POST', 'audio/mp4')); qc.invalidateQueries({ queryKey: ['conversations'] }); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setSendingFile(false); }
  };

  const react = (m: Row, emoji: string) => api<Message>(`/messages/${m.id}/reaction`, { method: 'PUT', body: { emoji } }).then((x) => replace(x)).catch((e) => toast(errorMessage(e), { tone: 'error' }));
  const remove = (m: Row) => Alert.alert('حذف الرسالة للجميع؟', 'تختفي من المحادثة عند الجميع.', [{ text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => api(`/messages/${m.id}`, { method: 'DELETE' }).then(() => { drop(m.id); metaQ.refetch(); qc.invalidateQueries({ queryKey: ['conversations'] }); }).catch((e) => toast(errorMessage(e), { tone: 'error' })) }]);
  const pin = (mid: string | null) => api(`/conversations/${id}/pin`, { method: 'PUT', body: { messageId: mid } }).then(() => { metaQ.refetch(); toast(mid ? 'ثُبّتت الرسالة' : 'أُلغي التثبيت'); }).catch((e) => toast(errorMessage(e), { tone: 'error' }));
  const actionsFor = (m: Row): SheetAction[] => {
    const mine = m.senderId === me?.id; const out: SheetAction[] = [];
    if (m.pending || m.failed) return out;
    out.push({ icon: 'reply', label: 'رد', onPress: () => startReply(m) });
    if (m.body && m.kind !== 'voice') out.push({ icon: 'copy', label: 'نسخ النص', onPress: () => { Clipboard.setStringAsync(m.body).then(() => toast('نُسخ النص')); } });
    if (mine && (m.kind === 'text' || m.kind === 'image' || !m.kind) && canStillEdit(m.createdAt)) out.push({ icon: 'edit', label: 'تعديل', onPress: () => startEdit(m) });
    if (meta?.canPin) out.push(meta.pinned?.id === m.id ? { icon: 'pin', label: 'إلغاء التثبيت', onPress: () => pin(null) } : { icon: 'pin', label: 'تثبيت في أعلى المحادثة', onPress: () => pin(m.id) });
    if (mine && m.kind !== 'announcement') out.push({ icon: 'delete', label: 'حذف للجميع', danger: true, onPress: () => remove(m) });
    if (!mine && m.senderId) {
      out.push({ icon: 'report', label: 'إبلاغ عن الرسالة', onPress: () => api('/reports', { body: { messageId: m.id, reason: 'إبلاغ من المستخدم' } }).then(() => toast('وصل البلاغ إلى اللجنة')).catch((e) => toast(errorMessage(e), { tone: 'error' })) });
      out.push({ icon: 'block', label: 'حظر المرسل', danger: true, onPress: () => api('/blocks', { body: { userId: m.senderId } }).then(() => { qc.invalidateQueries({ queryKey: key }); toast('تم الحظر', { undo: () => { api(`/blocks/${m.senderId}`, { method: 'DELETE' }).then(() => qc.invalidateQueries({ queryKey: key })); } }); }).catch((e) => toast(errorMessage(e), { tone: 'error' })) });
    }
    return out;
  };
  // Built when the sheet opens (an event), so the edit window is read then, not during render.
  const openSheet = (m: Row) => setSheet({ msg: m, actions: actionsFor(m) });
  const mute = async () => {
    const muted = meta?.muted ?? conv?.muted;
    await api(`/conversations/${id}/mute`, { body: { muted: !muted } }).catch(() => {});
    metaQ.refetch(); qc.invalidateQueries({ queryKey: ['conversations'] }); toast(muted ? 'أُلغي الكتم' : 'كُتمت الإشعارات');
  };
  const readUpTo = (m: Row) => !!meta?.readAt?.length && meta.readAt.every((at) => at >= m.createdAt);
  const kindLabel = meta?.kind ?? conv?.kind;
  const muted = meta?.muted ?? conv?.muted;
  const subtitle = [kindLabel === 'channel' ? 'كل أفراد العائلة' : kindLabel === 'direct' ? 'محادثة خاصة' : 'مجموعة',
    kindLabel !== 'direct' && meta?.memberCount ? `عدد الأعضاء: ${meta.memberCount}` : null, muted ? 'مكتومة' : null].filter(Boolean).join(' · ');

  const renderBubble = (item: Row, index: number, list: Row[], inSearch = false) => {
    const mine = item.senderId === me?.id;
    const prev = list[index + 1]; // visually above (the list is inverted)
    const newDay = !prev || dayKey(prev.createdAt) !== dayKey(item.createdAt);
    const grouped = !inSearch && !!prev && !newDay && prev.senderId === item.senderId && prev.kind !== 'announcement' && Date.parse(item.createdAt) - Date.parse(prev.createdAt) < GROUP_MS;
    const sep = newDay || inSearch ? (
      <View style={styles.dayRow} accessibilityRole="header"><View style={[styles.dayChip, { backgroundColor: c.surface, borderColor: c.hairline }]}><Text variant="caption" color="muted">{dayLabel(item.createdAt)}</Text></View></View>
    ) : null;
    if (item.kind === 'announcement') {
      return (
        <View>
          {sep}
          <Pressable accessibilityRole="button" accessibilityLabel={`إعلان: ${item.body}`} accessibilityHint="عرض الإعلان" onPress={() => item.refId && router.push(`/announcement/${item.refId}`)} onLongPress={() => openSheet(item)}
            style={[styles.card, { backgroundColor: c.primaryContainer, borderColor: c.primary }]}>
            <View style={[styles.cardIcon, { backgroundColor: c.primary }]}><Icon name="announce" size={20} color={c.onPrimary} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="caption" style={{ color: c.onPrimaryContainer, fontFamily: font.medium }}>إعلان من العائلة · {item.senderName}</Text>
              <Text variant="heading" style={{ color: c.onPrimaryContainer }}>{item.body}</Text>
              <Text variant="caption" style={{ color: c.onPrimaryContainer }}>اضغط لعرض الإعلان · {formatTime(item.createdAt)}</Text>
            </View>
          </Pressable>
          <Reactions item={item} onToggle={(e) => react(item, e)} mine={false} center />
        </View>
      );
    }
    // D62: a photo with no caption or quote shows without the bubble around it, the time laid over its corner.
    const photoOnly = !!item.mediaId && !item.body && !item.replyTo;
    const showName = !mine && kindLabel !== 'direct' && !grouped;
    const inlineMeta = !!item.body && item.kind !== 'voice' && !photoOnly;
    const label = `${mine ? 'أنت' : item.senderName}: ${item.replyTo ? `ردًا على ${item.replyTo.senderName || 'رسالة'}، ` : ''}${preview(item as Message)}. ${item.pending ? 'بانتظار الإرسال' : item.failed ? 'لم تُرسل' : formatTime(item.createdAt)}${item.editedAt ? '، معدّلة' : ''}`;
    return (
      <View>
        {sep}
        <SwipeToReply enabled={!inSearch && !item.pending && !item.failed} onReply={() => startReply(item)}>
        {photoOnly && showName ? <Text variant="caption" color="primary" style={{ fontFamily: font.medium, alignSelf: mine ? 'flex-start' : 'flex-end', marginTop: space.sm, marginHorizontal: 4 }}>{item.senderName}</Text> : null}
        <Pressable onLongPress={() => openSheet(item)} delayLongPress={300} accessibilityHint="اضغط مطولًا للرد أو التفاعل أو المزيد، أو اسحب جانبًا للرد" accessibilityLabel={label}
          accessibilityActions={!inSearch && !item.pending && !item.failed ? [{ name: 'reply', label: 'رد' }, { name: 'longpress', label: 'المزيد' }] : undefined}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'reply' ? startReply(item) : openSheet(item))}
          style={[styles.bubble, { marginTop: grouped || (photoOnly && showName) ? 2 : space.sm },
            photoOnly ? [styles.photoOnly, { alignSelf: mine ? 'flex-start' : 'flex-end' }]
            : mine ? { alignSelf: 'flex-start', backgroundColor: c.primaryContainer, borderTopStartRadius: grouped ? 18 : 6 }
              : { alignSelf: 'flex-end', backgroundColor: c.surface, borderColor: c.hairline, borderWidth: StyleSheet.hairlineWidth, borderTopEndRadius: grouped ? 18 : 6 },
            lit === item.id && { borderColor: c.primary, borderWidth: 2 }]}>
          {!photoOnly && showName ? <Text variant="caption" color="primary" style={{ fontFamily: font.medium }}>{item.senderName}</Text> : null}
          {item.replyTo ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`ردًا على ${item.replyTo.senderName || 'رسالة'}: ${item.replyTo.body}`} accessibilityHint="الانتقال إلى الرسالة الأصلية" disabled={inSearch || !item.replyTo.senderName}
              onPress={() => jumpTo(item.replyTo!.id)} style={[styles.quote, { borderStartColor: c.primary, backgroundColor: mine ? 'rgba(0,0,0,0.05)' : c.bg }]}>
              {item.replyTo.senderName ? <Text variant="caption" color="primary" style={{ fontFamily: font.medium }} numberOfLines={1}>{item.replyTo.senderName}</Text> : null}
              <Text variant="caption" color="muted" numberOfLines={2}>{item.replyTo.body}</Text>
            </Pressable>
          ) : null}
          {item.kind === 'voice' && item.voiceId ? <VoiceBubble id={item.voiceId} durationMs={item.durationMs} waveform={item.waveform} mine={mine} /> : null}
          {item.mediaId ? <RemoteImage id={item.mediaId} label={`صورة من ${mine ? 'أنت' : item.senderName}`} style={{ width: photoOnly ? 250 : 230, height: photoOnly ? 250 : 230, borderRadius: photoOnly ? 18 : 12 }} onPress={() => setViewing(item.mediaId!)} /> : null}
          {/* D63: short text keeps the time on the same line; longer text fills the width and the time drops under it. */}
          <View style={inlineMeta ? styles.textRow : undefined}>
          {item.body && item.kind !== 'voice' ? <Text selectable style={{ color: mine ? c.onPrimaryContainer : c.text, maxWidth: '100%' }}>{item.body}</Text> : null}
          <View style={[styles.meta, photoOnly && styles.metaOnPhoto, inlineMeta && { marginStart: 'auto' }]}>
            {item.editedAt ? <Text variant="caption" style={photoOnly ? { color: '#fff' } : undefined} color={photoOnly ? undefined : 'muted'}>معدّلة</Text> : null}
            <Text variant="caption" color={item.failed ? 'danger' : photoOnly ? undefined : 'muted'} style={photoOnly && !item.failed ? { color: '#fff' } : undefined}>{item.failed ? `⚠ ${item.failed}` : item.pending ? 'بانتظار الإرسال' : formatTime(item.createdAt)}</Text>
            {mine && !item.failed ? (item.pending ? <Icon name="history" size={14} color={c.muted} /> : <Icon name={readUpTo(item) ? 'checks' : 'check'} size={16} color={photoOnly ? '#fff' : readUpTo(item) ? c.primary : c.muted} />) : null}
          </View>
          </View>
        </Pressable>
        </SwipeToReply>
        <Reactions item={item} onToggle={(e) => react(item, e)} mine={mine} />
      </View>
    );
  };

  return (
    <KeyboardBox>
      <Stack.Screen options={{ title: meta?.title || conv?.title || 'محادثة', headerTitle: () => (
        // D63: picture, name and a line under it. No "last seen": the app does not track when people are online.
        <Pressable style={styles.headerTitle} disabled={!meta?.canEditPhoto || !me?.photos} onPress={() => setPhotoSheet(true)}
          accessibilityRole={meta?.canEditPhoto && me?.photos ? 'button' : 'header'} accessibilityHint={meta?.canEditPhoto && me?.photos ? 'تغيير صورة المجموعة' : undefined}
          accessibilityLabel={`${meta?.title || conv?.title || 'محادثة'}، ${subtitle}`}>
          <ConversationAvatar kind={kindLabel} title={meta?.title || conv?.title || 'م'} photoId={meta ? meta.photoId : conv?.photoId} size={38} />
          <View style={{ flexShrink: 1 }}>
            <Text variant="heading" numberOfLines={1}>{meta?.title || conv?.title || 'محادثة'}</Text>
            {subtitle ? <Text variant="caption" color="muted" numberOfLines={1}>{subtitle}</Text> : null}
          </View>
        </Pressable>
      ), headerRight: () => (
        <View style={{ flexDirection: 'row' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={searching ? 'إغلاق البحث' : 'البحث في المحادثة'} onPress={() => { setSearching((s) => !s); setQuery(''); }} hitSlop={8} style={styles.headerBtn}>
            <Icon name={searching ? 'close' : 'search'} color={c.primary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={(meta?.muted ?? conv?.muted) ? 'إلغاء كتم المحادثة' : 'كتم المحادثة'} onPress={mute} hitSlop={8} style={styles.headerBtn}>
            <Icon name={(meta?.muted ?? conv?.muted) ? 'bell' : 'mute'} color={c.primary} />
          </Pressable>
        </View>
      ) }} />
      <OfflineBanner />
      <ActionSheet visible={photoSheet} title="صورة المجموعة" mine={null} onClose={() => setPhotoSheet(false)}
        actions={[{ icon: 'image', label: meta?.photoId ? 'تغيير صورة المجموعة' : 'إضافة صورة للمجموعة', onPress: changeGroupPhoto },
          ...(meta?.photoId ? [{ icon: 'delete' as const, label: 'إزالة الصورة', danger: true, onPress: removeGroupPhoto }] : [])]} />
      <ImageViewer id={viewing} label="صورة من المحادثة" onClose={() => setViewing(null)} />
      <ActionSheet visible={!!sheetFor} title={sheetFor ? `${sheetFor.senderName}: ${preview(sheetFor as Message)}` : undefined} mine={sheetFor?.reactions?.find((r) => r.mine)?.emoji ?? null}
        onReact={sheetFor && !sheetFor.pending && !sheetFor.failed ? (e) => react(sheetFor, e) : undefined} actions={sheet?.actions ?? []} onClose={() => setSheet(null)} />
      {searching ? (
        <View style={[styles.searchBar, { backgroundColor: c.surface, borderBottomColor: c.hairline }]}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="ابحث في الرسائل…" placeholderTextColor={c.muted} accessibilityLabel="البحث في الرسائل" returnKeyType="search"
            style={[t.body, { flex: 1, color: c.text, writingDirection: 'rtl', minHeight: MIN_TOUCH }]} testID="chat-search" />
        </View>
      ) : meta?.pinned ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`رسالة مثبتة: ${preview(meta.pinned)}`} accessibilityHint="عرض الرسالة كاملة"
          onPress={() => Alert.alert(`مثبتة · ${meta.pinned!.senderName}`, preview(meta.pinned!), meta.canPin ? [{ text: 'إلغاء التثبيت', style: 'destructive', onPress: () => pin(null) }, { text: 'إغلاق', style: 'cancel' }] : [{ text: 'إغلاق' }])}
          style={[styles.pinned, { backgroundColor: c.surface, borderBottomColor: c.hairline }]}>
          <Icon name="pin" size={18} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="primary" style={{ fontFamily: font.medium }}>رسالة مثبتة</Text>
            <Text variant="caption" numberOfLines={1}>{preview(meta.pinned)}</Text>
          </View>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <ChatPattern />
        {searching ? (
          debounced.length < 2 ? <View style={{ padding: space.lg }}><Text color="muted" align="center">اكتب كلمتين أو أكثر للبحث في هذه المحادثة.</Text></View>
            : results.isLoading ? <View style={{ padding: space.lg }}><SkeletonList count={3} /></View>
            : results.isError ? <ErrorState message={errorMessage(results.error)} onRetry={() => results.refetch()} />
            : !results.data?.length ? <View style={{ padding: space.lg }}><EmptyState compact icon="search" title="لا نتائج" body="جرّب كلمة أخرى." /></View>
            : <FlashList data={results.data as Row[]} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: space.md }} renderItem={({ item, index }) => renderBubble(item, index, results.data as Row[], true)} />
        ) : q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList count={5} /></View>
          : q.isError && !rows.length ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
          // Outside the inverted list: FlashList flips its empty component differently per platform (text showed upside down).
          : !rows.length ? <View style={{ flex: 1, justifyContent: 'center' }}><EmptyState icon="chats" title="لا رسائل بعد" body="اكتب أول رسالة." /></View>
          : (
            <FlashList
              ref={listRef} data={rows} inverted keyExtractor={(m) => m.clientId || m.id} extraData={{ meta, me: me?.id }}
              contentContainerStyle={{ paddingHorizontal: space.md, paddingVertical: space.sm }}
              onEndReached={() => q.hasNextPage && q.fetchNextPage()}
              onScroll={(e) => { const away = e.nativeEvent.contentOffset.y > 320; if (away !== !!anchor) setAnchor(away ? rows[0]?.id ?? null : null); }} scrollEventThrottle={100}
              renderItem={({ item, index }) => renderBubble(item, index, rows)} />
          )}
        {anchor && !searching ? (
          <Pressable accessibilityRole="button" accessibilityLabel={newer > 0 ? `الانتقال إلى آخر الرسائل، ${newer} جديدة` : 'الانتقال إلى آخر الرسائل'} onPress={() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); setAnchor(null); }}
            style={[styles.toBottom, { backgroundColor: c.surface, borderColor: c.hairline }]} testID="chat-to-bottom">
            <Icon name="down" size={22} color={c.text} />
            {newer > 0 ? <View style={[styles.newBadge, { backgroundColor: c.primary }]}><Text variant="caption" style={{ color: c.onPrimary, fontFamily: font.medium }}>{newer > 99 ? '99+' : newer}</Text></View> : null}
          </Pressable>
        ) : null}
      </View>
      {outbox.some((o) => o.failed) ? (
        <Pressable accessibilityRole="button" onPress={() => { outbox.filter((o) => o.failed).forEach((o) => useOutbox.getState().remove(o.id)); }} style={{ padding: space.sm, backgroundColor: c.surface }}>
          <Text variant="caption" color="danger" align="center">بعض الرسائل لم تُرسل. اضغط لإزالتها.</Text>
        </Pressable>
      ) : null}
      {mode ? (
        <View style={[styles.modeBar, { backgroundColor: c.surface, borderTopColor: c.hairline }]}>
          <View style={[styles.modeLine, { backgroundColor: c.primary }]} />
          <Icon name={mode.kind === 'reply' ? 'reply' : 'edit'} size={18} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="primary" style={{ fontFamily: font.medium }}>{mode.kind === 'reply' ? `رد على ${mode.msg.senderId === me?.id ? 'نفسك' : mode.msg.senderName}` : 'تعديل الرسالة'}</Text>
            <Text variant="caption" color="muted" numberOfLines={1}>{preview(mode.msg as Message)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={mode.kind === 'reply' ? 'إلغاء الرد' : 'إلغاء التعديل'} onPress={cancelMode} hitSlop={8} style={styles.headerBtn}><Icon name="close" size={20} color={c.muted} /></Pressable>
        </View>
      ) : null}
      <View style={[styles.composer, { paddingBottom: insets.bottom + space.sm, backgroundColor: c.bg }]}>
        {voice.recording ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="إلغاء التسجيل" onPress={() => voice.cancel()} style={[styles.send, { backgroundColor: c.surface }]}><Icon name="delete" color={c.danger} /></Pressable>
            <View style={[styles.pill, styles.recording, { borderColor: c.danger, backgroundColor: c.surface }]} accessibilityLiveRegion="polite">
              <View style={[styles.recDot, { backgroundColor: c.danger }]} />
              <Text style={{ color: c.danger, fontFamily: font.medium }}>{clock(voice.seconds)}</Text>
              <Text variant="caption" color="muted" style={{ flex: 1 }}>{voice.atLimit ? 'بلغت 3 دقائق، اضغط إرسال' : 'جارٍ التسجيل… الحد 3 دقائق'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="إرسال الرسالة الصوتية" onPress={sendVoice} style={[styles.send, { backgroundColor: c.primary }]} testID="voice-send"><Icon name="send" color={c.onPrimary} /></Pressable>
          </>
        ) : (
          <>
            {/* D63: one rounded bar holds the text and the photo button; the round send or record button sits beside it. */}
            <View style={[styles.pill, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <TextInput ref={inputRef} value={text} onChangeText={setText} placeholder={mode?.kind === 'edit' ? 'عدّل الرسالة…' : 'اكتب رسالة…'} placeholderTextColor={c.muted} multiline maxLength={4000}
                accessibilityLabel="نص الرسالة" style={[t.body, styles.input, { color: c.text, writingDirection: 'rtl' }]} />
              {me?.photos && mode?.kind !== 'edit' ? (
                <Pressable accessibilityRole="button" accessibilityLabel="إرسال صورة" accessibilityHint={!online ? 'يحتاج اتصالًا بالإنترنت' : text.trim() ? 'يُرسل النص المكتوب تعليقًا على الصورة' : 'اكتب نصًا أولًا ليُرسل مع الصورة'} accessibilityState={{ disabled: !online || sendingFile, busy: sendingFile }}
                  disabled={!online || sendingFile} onPress={sendPhoto} style={[styles.pillBtn, { opacity: !online || sendingFile ? 0.5 : 1 }]} testID="chat-photo">
                  {sendingFile ? <ActivityIndicator color={c.primary} accessibilityLabel="جارٍ الإرسال" /> : <Icon name="image" color={c.muted} />}
                </Pressable>
              ) : null}
            </View>
            {!text.trim() && me?.photos && VOICE_SUPPORTED && !mode ? (
              <Pressable accessibilityRole="button" accessibilityLabel="تسجيل رسالة صوتية" accessibilityHint="اضغط للبدء، ثم اضغط إرسال" disabled={sendingFile} onPress={startVoice}
                style={[styles.send, { backgroundColor: c.primary, opacity: sendingFile ? 0.5 : 1 }]} testID="voice-record">
                <Icon name="mic" color={c.onPrimary} />
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={mode?.kind === 'edit' ? 'حفظ التعديل' : 'إرسال'} accessibilityState={{ disabled: !text.trim() || editing }} disabled={!text.trim() || editing} onPress={send}
                style={[styles.send, { backgroundColor: text.trim() || editing ? c.primary : c.skeleton }]}>
                {editing ? <ActivityIndicator color={c.onPrimary} /> : <Icon name={mode?.kind === 'edit' ? 'approve' : 'send'} color={text.trim() ? c.onPrimary : c.muted} />}
              </Pressable>
            )}
          </>
        )}
      </View>
    </KeyboardBox>
  );
}

function Reactions({ item, onToggle, mine, center }: { item: Row; onToggle: (emoji: string) => void; mine: boolean; center?: boolean }) {
  const { c } = useTheme();
  if (!item.reactions?.length) return null;
  return (
    <View style={[styles.reactions, { alignSelf: center ? 'center' : mine ? 'flex-start' : 'flex-end' }]}>
      {item.reactions.map((r) => (
        <Pressable key={r.emoji} accessibilityRole="button" accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? '، تفاعلك' : ''}`} accessibilityHint={r.mine ? 'اضغط لإزالة تفاعلك' : 'اضغط للتفاعل بنفس الرمز'} onPress={() => onToggle(r.emoji)}
          style={[styles.reaction, { backgroundColor: r.mine ? c.primaryContainer : c.surface, borderColor: r.mine ? c.primary : c.hairline }]}>
          <Text style={{ fontSize: 15, lineHeight: 20 }}>{r.emoji}</Text>
          {r.count > 1 ? <Text variant="caption" style={{ color: r.mine ? c.onPrimaryContainer : c.muted }}>{r.count}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: space.md, paddingVertical: space.sm, gap: 4 },
  quote: { borderStartWidth: 3, borderRadius: 8, paddingHorizontal: space.sm, paddingVertical: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  textRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: space.sm },
  photoOnly: { padding: 0, backgroundColor: 'transparent', overflow: 'hidden', borderRadius: 18 },
  metaOnPhoto: { position: 'absolute', bottom: 8, end: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -4, marginHorizontal: space.sm, zIndex: 1 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 28, minWidth: 36, paddingHorizontal: 8, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
  dayRow: { alignItems: 'center', marginVertical: space.md },
  dayChip: { paddingHorizontal: space.md, paddingVertical: 3, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  card: { flexDirection: 'row', gap: space.md, alignItems: 'center', borderWidth: 1.5, borderRadius: radius.card, padding: space.md, marginVertical: space.sm, width: '100%' },
  cardIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: MIN_TOUCH },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  modeBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingStart: space.md, paddingEnd: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  modeLine: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.sm },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', minHeight: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, paddingStart: space.md, paddingEnd: 4 },
  pillBtn: { width: MIN_TOUCH, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: 240 },
  toBottom: { position: 'absolute', bottom: space.md, end: space.md, width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  newBadge: { position: 'absolute', top: -8, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 48, maxHeight: 140, paddingVertical: 12 },
  recording: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  recDot: { width: 10, height: 10, borderRadius: 5 },
  send: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  headerBtn: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
