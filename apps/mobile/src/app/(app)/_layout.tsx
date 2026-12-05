import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { registerPush } from '@/lib/push';
import { stackOptions } from '@/components/header';

export default function AppLayout() {
  const { c } = useTheme();
  useEffect(() => {
    registerPush(false); // refresh the token silently if permission was already granted; never prompts here
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d = r.notification.request.content.data as Record<string, string>;
      if (d.type === 'message' && d.conversationId) router.push(`/chat/${d.conversationId}`);
      else if (d.type === 'announcement' && d.id) router.push(`/announcement/${d.id}`);
      else if (d.type === 'request') router.push('/account/requests');
      else if (d.type === 'report') router.push('/admin/reports');
      else if (d.type === 'notification') router.push('/notifications');
    });
    return () => sub.remove();
  }, []);
  return (
    <Stack screenOptions={stackOptions(c)}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="admin" options={{ headerShown: false }} />
      <Stack.Screen name="account" options={{ headerShown: false }} />
      <Stack.Screen name="announcement/new" options={{ presentation: 'modal', title: 'إعلان جديد' }} />
      <Stack.Screen name="chat/new" options={{ presentation: 'modal', title: 'محادثة جديدة' }} />
      <Stack.Screen name="household/request" options={{ presentation: 'modal', title: 'طلب تعديل' }} />
      <Stack.Screen name="household/status" options={{ presentation: 'modal', title: 'السكن والاحتياجات' }} />
      <Stack.Screen name="household/profile" options={{ presentation: 'modal', title: 'بيانات التواصل والبيت' }} />
      <Stack.Screen name="household/aid-request" options={{ presentation: 'modal', title: 'طلب مساعدة' }} />
      <Stack.Screen name="notifications" options={{ title: 'الإشعارات' }} />
      <Stack.Screen name="tree/[id]" options={{ title: 'شجرة العائلة' }} />
      <Stack.Screen name="memorial" options={{ title: 'في الذاكرة' }} />
      <Stack.Screen name="pride" options={{ title: 'فخر العائلة' }} />
      <Stack.Screen name="history" options={{ title: 'تاريخ العائلة' }} />
    </Stack>
  );
}
