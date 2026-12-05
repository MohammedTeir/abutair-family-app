import { View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { Conversation } from '@abutair/shared';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Avatar, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { OfflineBanner } from '@/components/screen';
import { Icon } from '@/components/icon';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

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
            renderItem={({ item }) => (
              <ListRow
                title={item.title || 'محادثة'}
                subtitle={item.lastMessage ? `${item.lastMessage.slice(0, 60)}${item.lastAt ? ` · ${relativeTime(item.lastAt)}` : ''}` : item.kind === 'channel' ? 'قناة كل العائلة' : 'لا رسائل بعد'}
                icon={item.kind === 'channel' ? 'family' : item.kind === 'group' ? 'meeting' : undefined}
                label={`${item.title}${item.unread ? `، ${item.unread} رسائل غير مقروءة` : ''}`}
                onPress={() => router.push(`/chat/${item.id}`)}
                right={
                  <View style={{ alignItems: 'center', gap: 4 }}>
                    {item.kind === 'direct' ? <Avatar name={item.title || 'عضو'} size={36} photoId={item.photoId} /> : null}
                    {item.muted ? <Icon name="mute" size={16} color={c.muted} /> : null}
                    {item.unread ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><Text variant="caption" style={{ color: c.surface }}>{item.unread}</Text></View> : null}
                  </View>
                }
              />
            )} />
        )}
    </View>
  );
}
