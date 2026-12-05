import { Stack } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { font } from '@/theme';
export default function OnboardingLayout() {
  const { c } = useTheme(); const { me } = useMe();
  const requested = me?.joinStatus === 'pending';
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily: font.bold, color: c.text }, headerTintColor: c.primary, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={!requested}><Stack.Screen name="join" options={{ title: 'الانضمام إلى العائلة' }} /></Stack.Protected>
      <Stack.Protected guard={requested}><Stack.Screen name="pending" options={{ title: 'بانتظار الموافقة' }} /></Stack.Protected>
    </Stack>
  );
}
