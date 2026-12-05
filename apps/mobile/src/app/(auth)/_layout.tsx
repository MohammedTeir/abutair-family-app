import { Stack } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { font } from '@/theme';
export const unstable_settings = { initialRouteName: 'welcome' };
export default function AuthLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily: font.bold, color: c.text }, headerTintColor: c.primary, contentStyle: { backgroundColor: c.bg }, title: '' }}>
    <Stack.Screen name="welcome" options={{ headerShown: false }} />
  </Stack>;
}
