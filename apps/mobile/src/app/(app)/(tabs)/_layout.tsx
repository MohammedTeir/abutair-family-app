import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router/tabs';
import { useQuery } from '@tanstack/react-query';
import type { Conversation } from '@abutair/shared';
import { Icon, type IconName } from '@/components/icon';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api';
import { font } from '@/theme';

const tab = (name: IconName) => function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) { return <Icon name={name} color={String(color)} active={focused} size={26} />; };

export default function TabsLayout() {
  const { c } = useTheme(); const { isAdmin } = useMe();
  const convs = useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations') });
  const unread = convs.data?.reduce((n, x) => n + (x.muted ? 0 : x.unread), 0) ?? 0;
  return (
    <Tabs screenOptions={{
      headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily: font.bold, color: c.text, fontSize: 22 }, headerTitleAlign: 'left',
      tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted, tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.hairline, minHeight: 64 },
      tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12 }, tabBarAllowFontScaling: false, sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: 'الرئيسية', headerTitle: 'عائلة أبو طير', tabBarIcon: tab('home'), tabBarAccessibilityLabel: 'الرئيسية' }} />
      <Tabs.Screen name="chats" options={{ title: 'المحادثات', tabBarIcon: tab('chats'), tabBarBadge: unread ? (unread > 99 ? '\u206699+\u2069' : unread) : undefined, tabBarBadgeStyle: { backgroundColor: c.accent, fontFamily: font.medium }, tabBarAccessibilityLabel: unread ? `المحادثات، ${unread} غير مقروءة` : 'المحادثات' }} />
      <Tabs.Screen name="family" options={{ title: 'العائلة', tabBarIcon: tab('family') }} />
      <Tabs.Screen name="household" options={{ title: 'أسرتي', tabBarIcon: tab('household') }} />
      <Tabs.Screen name="admin" options={{ title: 'الإدارة', headerTitle: 'لوحة الحصر', tabBarIcon: tab('census'), href: isAdmin ? undefined : null }} />
    </Tabs>
  );
}
