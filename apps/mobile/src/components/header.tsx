import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { Icon } from './icon';
import { font, MIN_TOUCH, type Colors } from '@/theme';

/** Nested stacks (admin, account): the first screen has no native back button, so every screen there uses this one. router.back() pops the inner stack first, then leaves the group. */
function Back({ tint }: { tint: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
      <Icon name="back" color={tint} size={24} />
    </Pressable>
  );
}

export const stackOptions = (c: Colors, nested = false) => ({
  headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily: font.bold, color: c.text }, headerTintColor: c.primary,
  contentStyle: { backgroundColor: c.bg }, headerBackButtonDisplayMode: 'minimal' as const,
  ...(nested ? { headerLeft: () => <Back tint={c.primary} /> } : {}),
});
