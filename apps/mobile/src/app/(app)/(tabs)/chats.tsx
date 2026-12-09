import { Pressable, StyleSheet, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { Conversation } from '@abutair/shared';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui';
import { ConversationAvatar } from '@/components/chat/conv-avatar';
import { OfflineBanner } from '@/components/screen';
import { Icon } from '@/components/icon';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { font, space } from '@/theme';

export default function Chats() {
  const { c } = useTheme(); const nav = useNavigation();
  const q = useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations'), refetchInterval: 20_000 });
  useLayoutEffect(() => { nav.setOptions({ headerRight: () => <View style={{ marginHorizontal: space.md }}><Button compact variant="text" icon="add" label="جديدة" onPress={() => router.push('/chat/new')} /></View> }); }, [nav]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <OfflineBanner />
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View>
        : q.isError && !q.data ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : (
          <FlashList data={q.data ?? []} keyExtractor={(x) => x.id} onRefresh={() => q.refetch()} refreshing={q.isRefetching}
            ListEmptyComponent={<EmptyState icon="chats" title="لا توجد محادثات" body="ابدأ محادثة مع أحد أفراد العائلة." action={{ label: 'محادثة جديدة', onPress: () => router.push('/chat/new') }} />}
            renderItem={({ item }) => <ChatRow item={item} />} />
        )}
    </View>
  );
}

/** D64: picture, name and time on the first line; last message, mute and unread count on the second. */
function ChatRow({ item }: { item: Conversation }) {
  const { c } = useTheme();
  const title = item.title || 'محادثة';
  const last = item.lastMessage ?? (item.kind === 'channel' ? 'قناة كل العائلة' : 'لا رسائل بعد');
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/chat/${item.id}`)}
      accessibilityLabel={`${title}${item.kind === 'group' ? '، مجموعة' : ''}. ${last}${item.lastAt ? `، ${relativeTime(item.lastAt)}` : ''}${item.unread ? `، ${item.unread} رسائل غير مقروءة` : ''}${item.muted ? '، مكتومة' : ''}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.primaryContainer }]}>
      <ConversationAvatar kind={item.kind} title={title} photoId={item.photoId} />
      <View style={[styles.body, { borderBottomColor: c.hairline }]}>
        <View style={styles.line}>
          <Text variant="heading" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
          {item.lastAt ? <Text variant="caption" style={{ color: item.unread ? c.primary : c.muted, fontFamily: item.unread ? font.medium : undefined }}>{relativeTime(item.lastAt)}</Text> : null}
        </View>
        <View style={styles.line}>
          <Text color="muted" numberOfLines={1} style={{ flex: 1 }}>{last}</Text>
          {item.muted ? <Icon name="mute" size={16} color={c.muted} /> : null}
          {item.unread ? <View style={[styles.badge, { backgroundColor: c.primary }]}><Text variant="caption" style={{ color: c.onPrimary, fontFamily: font.medium }}>{item.unread > 99 ? '\u206699+\u2069' : item.unread}</Text></View> : null}
        </View>
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 76 },
  body: { flex: 1, gap: 3, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, alignSelf: 'stretch', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
