import type { InputRef } from '@/components/field';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, TextInput, Pressable, KeyboardAvoidingView, Platform, StyleSheet, Alert } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { Conversation, Message } from '@abutair/shared';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui';
import { OfflineBanner } from '@/components/screen';
import { toast } from '@/components/toast';
import { api, API_URL, errorMessage } from '@/lib/api';
import { useShallow } from 'zustand/react/shallow';
import { useOutbox, newClientId, flush } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { formatTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { font, space, type as t, MIN_TOUCH } from '@/theme';

type Row = Message & { pending?: boolean; failed?: string };

/** Live updates over a WebSocket to the conversation's Durable Object; falls back to polling when the socket drops. */
function useLive(id: string, onMessage: (m: Message) => void) {
  const token = useSession((s) => s.tokens?.accessToken);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!token || Platform.OS === 'web') return;
    let ws: WebSocket | null = null; let stop = false; let retry: ReturnType<typeof setTimeout>; let ping: ReturnType<typeof setInterval>;
    const connect = () => {
      ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/v1/conversations/${id}/live`, ['bearer', token]);
      ws.onopen = () => { setLive(true); ping = setInterval(() => ws?.send('ping'), 25_000); };
      ws.onmessage = (e) => { try { const d = JSON.parse(String(e.data)); if (d.type === 'message') onMessage(d.message); } catch { /* pong */ } };
      ws.onclose = () => { setLive(false); clearInterval(ping); if (!stop) retry = setTimeout(connect, 5000); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => { stop = true; clearTimeout(retry); clearInterval(ping); ws?.close(); };
  }, [id, token, onMessage]);
  return live;
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { c } = useTheme(); const { me } = useMe(); const qc = useQueryClient(); const insets = useSafeAreaInsets();
  const [text, setText] = useState(''); const inputRef = useRef<InputRef>(null);
  const conv = qc.getQueryData<Conversation[]>(['conversations'])?.find((x) => x.id === id);
  const key = ['messages', id];
  const q = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api<Message[]>(`/conversations/${id}/messages${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '', getNextPageParam: (last) => (last.length === 50 ? last[last.length - 1].createdAt : undefined),
  });
  const onMessage = useMemo(() => (m: Message) => {
    qc.setQueryData<InfiniteData<Message[]>>(key, (old) => {
      if (!old || old.pages.some((p) => p.some((x) => x.id === m.id))) return old;
      return { ...old, pages: [[m, ...old.pages[0]], ...old.pages.slice(1)] };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const live = useLive(id, onMessage);
  useQuery({ queryKey: ['poll', id], queryFn: async () => { await q.refetch(); return 1; }, refetchInterval: live ? false : 10_000, enabled: !live && !!q.data });
  const latestId = q.data?.pages[0]?.[0]?.id;
  useEffect(() => { api(`/conversations/${id}/read`, { body: {} }).then(() => qc.invalidateQueries({ queryKey: ['conversations'] })).catch(() => {}); }, [id, latestId, qc]);
  const outbox = useOutbox(useShallow((s) => s.items.filter((i) => i.conversationId === id)));
  const rows: Row[] = useMemo(() => {
    const server = q.data?.pages.flat() ?? [];
    const sent = new Set(server.map((m) => m.clientId));
    const pend: Row[] = outbox.filter((o) => !sent.has(String(o.body.clientId))).map((o) => ({ id: o.id, conversationId: id, senderId: me?.id ?? '', senderName: me?.fullName ?? '', body: String(o.body.body), createdAt: o.createdAt, clientId: String(o.body.clientId), pending: !o.failed, failed: o.failed }));
    return [...pend.reverse(), ...server];
  }, [q.data, outbox, id, me]);

  const send = () => {
    const body = text.trim(); if (!body) return;
    const clientId = newClientId();
    useOutbox.getState().add({ id: clientId, kind: 'message', path: `/conversations/${id}/messages`, body: { body, clientId }, conversationId: id, createdAt: new Date().toISOString() });
    setText('');
  };
  const onLongPress = (m: Row) => {
    if (m.senderId === me?.id || !m.senderId) return;
    Alert.alert(m.senderName, undefined, [
      { text: 'إبلاغ عن الرسالة', onPress: () => api('/reports', { body: { messageId: m.id, reason: 'إبلاغ من المستخدم' } }).then(() => toast('وصل البلاغ إلى اللجنة')).catch((e) => toast(errorMessage(e), { tone: 'error' })) },
      { text: 'حظر المرسل', style: 'destructive', onPress: () => api('/blocks', { body: { userId: m.senderId } }).then(() => { qc.invalidateQueries({ queryKey: key }); toast('تم الحظر', { undo: () => { api(`/blocks/${m.senderId}`, { method: 'DELETE' }).then(() => qc.invalidateQueries({ queryKey: key })); } }); }).catch((e) => toast(errorMessage(e), { tone: 'error' })) },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };
  const mute = async () => {
    await api(`/conversations/${id}/mute`, { body: { muted: !conv?.muted } }).catch(() => {});
    qc.invalidateQueries({ queryKey: ['conversations'] }); toast(conv?.muted ? 'أُلغي الكتم' : 'كُتمت الإشعارات');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{ title: conv?.title || 'محادثة', headerRight: () => (
        <Pressable accessibilityRole="button" accessibilityLabel={conv?.muted ? 'إلغاء كتم المحادثة' : 'كتم المحادثة'} onPress={mute} hitSlop={8} style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={conv?.muted ? 'bell' : 'mute'} color={c.primary} />
        </Pressable>
      ) }} />
      <OfflineBanner />
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList count={5} /></View>
        : q.isError && !rows.length ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : (
          <FlashList
            data={rows} inverted keyExtractor={(m) => m.clientId || m.id}
            contentContainerStyle={{ padding: space.md }}
            onEndReached={() => q.hasNextPage && q.fetchNextPage()}
            ListEmptyComponent={<View style={{ transform: [{ scaleY: -1 }] }}><EmptyState icon="chats" title="لا رسائل بعد" body="اكتب أول رسالة." /></View>}
            renderItem={({ item }) => {
              const mine = item.senderId === me?.id;
              return (
                <Pressable onLongPress={() => onLongPress(item)} accessibilityHint={mine ? undefined : 'اضغط مطولًا للإبلاغ أو الحظر'}
                  accessibilityLabel={`${mine ? 'أنت' : item.senderName}: ${item.body}. ${item.pending ? 'بانتظار الإرسال' : item.failed ? 'لم تُرسل' : formatTime(item.createdAt)}`}
                  style={[styles.bubble, mine ? { alignSelf: 'flex-start', backgroundColor: c.primaryContainer } : { alignSelf: 'flex-end', backgroundColor: c.surface, borderColor: c.hairline, borderWidth: 1 }]}>
                  {!mine && conv?.kind !== 'direct' ? <Text variant="caption" color="primary" style={{ fontFamily: font.medium }}>{item.senderName}</Text> : null}
                  <Text selectable style={{ color: mine ? c.onPrimaryContainer : c.text }}>{item.body}</Text>
                  <Text variant="caption" color={item.failed ? 'danger' : 'muted'}>{item.failed ? `⚠ ${item.failed}` : item.pending ? '◷ بانتظار الإرسال' : formatTime(item.createdAt)}</Text>
                </Pressable>
              );
            }} />
        )}
      {outbox.some((o) => o.failed) ? (
        <Pressable accessibilityRole="button" onPress={() => { outbox.filter((o) => o.failed).forEach((o) => useOutbox.getState().remove(o.id)); }} style={{ padding: space.sm }}>
          <Text variant="caption" color="danger" align="center">بعض الرسائل لم تُرسل. اضغط لإزالتها.</Text>
        </Pressable>
      ) : null}
      <View style={[styles.composer, { paddingBottom: insets.bottom + space.sm, backgroundColor: c.surface, borderTopColor: c.hairline }]}>
        <TextInput ref={inputRef} value={text} onChangeText={setText} placeholder="اكتب رسالة…" placeholderTextColor={c.muted} multiline maxLength={4000}
          accessibilityLabel="نص الرسالة" style={[t.body, styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg, writingDirection: 'rtl' }]} />
        <Pressable accessibilityRole="button" accessibilityLabel="إرسال" accessibilityState={{ disabled: !text.trim() }} disabled={!text.trim()} onPress={() => { send(); flush(); }}
          style={[styles.send, { backgroundColor: text.trim() ? c.primary : c.skeleton }]}>
          <Icon name="send" color={text.trim() ? c.onPrimary : c.muted} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: space.md, paddingVertical: space.sm, marginVertical: 3, gap: 2 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: MIN_TOUCH, maxHeight: 140, borderWidth: 1.5, borderRadius: 22, paddingHorizontal: space.md, paddingVertical: 10 },
  send: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
