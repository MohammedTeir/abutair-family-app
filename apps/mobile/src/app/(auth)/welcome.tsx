import { Image, View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

/** Onboarding 1/2: what the app is. No account wall before this; the account is required because all content is private (DESIGN D3). */
export default function Welcome() {
  const { c } = useTheme(); const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.lg, backgroundColor: c.bg }]}>
      <View style={styles.hero}>
        {/* The family's own logo (DESIGN D19), on its cream disc so it reads in dark mode too. */}
        <Image source={require('../../../assets/brand/logo.png')} style={styles.mark} accessibilityRole="image" accessibilityLabel="شعار عائلة أبو طير: عطاء، محبة، تواصل" />
        <Text variant="display" align="center" accessibilityRole="header">عائلة أبو طير</Text>
        <Text color="muted" align="center">إعلانات العائلة، والتواصل بين الأسر، وسجل العائلة — في مكان واحد خاص بأبناء العائلة فقط.</Text>
      </View>
      <View style={{ gap: space.sm }}>
        <Button label="ابدأ" onPress={() => router.push('/(auth)/privacy')} testID="welcome-start" />
        <Button label="تخطَّ إلى تسجيل الدخول" variant="text" onPress={() => router.push('/(auth)/phone')} testID="welcome-skip" />
        <Button label="لدي حساب، أدخل برمز دخول" variant="text" onPress={() => router.push('/(auth)/code')} testID="welcome-code" />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: space.xl, justifyContent: 'space-between' },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, maxWidth: 520, alignSelf: 'center' },
  mark: { width: 150, height: 150 },
});
