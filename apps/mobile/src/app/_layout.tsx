import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack, SplashScreen, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts, IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic';
import * as Notifications from 'expo-notifications';
import { queryClient, persister, shouldPersist } from '@/lib/query';
import { useSession } from '@/lib/session';
import { useOutbox } from '@/lib/outbox';
import '@/lib/net';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { ToastHost } from '@/components/toast';
import { UpdateBanner } from '@/components/update-banner';
import { initSelfUpdate } from '@/lib/self-update';
import { usePrefs } from '@/lib/prefs';
import { font } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
// Native: forcesRTL in app.json (expo-localization) makes the whole layout RTL from first launch.
// Web (review build only): the document direction does the same in the browser.
if (Platform.OS === 'web' && typeof document !== 'undefined') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; }
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

function Gate() {
  const ready = useSession((s) => s.ready);
  const signedIn = useSession((s) => !!s.tokens);
  const { me, query } = useMe();
  const { c, dark } = useTheme();
  const status = me?.status;
  const settled = ready && (!signedIn || !!me || query.isError);
  useEffect(() => { if (settled) SplashScreen.hideAsync().catch(() => {}); }, [settled]);
  if (!settled) return null;
  const active = signedIn && status === 'active';
  const navTheme = { ...(dark ? DarkTheme : DefaultTheme), colors: { ...(dark ? DarkTheme : DefaultTheme).colors, background: c.bg, card: c.surface, text: c.text, primary: c.primary, border: c.hairline } };
  return (
    <ThemeProvider value={navTheme}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily: font.bold } }}>
        <Stack.Protected guard={!signedIn}><Stack.Screen name="(auth)" /></Stack.Protected>
        <Stack.Protected guard={signedIn && !active}><Stack.Screen name="(onboarding)" /></Stack.Protected>
        <Stack.Protected guard={active}><Stack.Screen name="(app)" /></Stack.Protected>
      </Stack>
      <UpdateBanner />
      <ToastHost />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_700Bold });
  const load = useSession((s) => s.load);
  const loadOutbox = useOutbox((s) => s.load);
  useEffect(() => { load(); loadOutbox(); usePrefs.getState().load(); initSelfUpdate(); }, [load, loadOutbox]);
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * 24 * 3600_000, dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' && shouldPersist(q.queryKey) } }}>
          <Gate />
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
