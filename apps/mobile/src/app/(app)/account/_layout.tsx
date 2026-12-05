import { Stack } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { stackOptions } from '@/components/header';
export default function AccountLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={stackOptions(c, true)}>
    <Stack.Screen name="index" options={{ title: 'الحساب' }} />
    <Stack.Screen name="delete" options={{ title: 'حذف الحساب' }} />
    <Stack.Screen name="requests" options={{ title: 'طلباتي' }} />
    <Stack.Screen name="device-code" options={{ title: 'الدخول من جهاز جديد' }} />
  </Stack>;
}
