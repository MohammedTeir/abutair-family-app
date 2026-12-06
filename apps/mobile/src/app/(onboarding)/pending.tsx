import { View } from 'react-native';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { signOutEverywhere } from '@/lib/signout';
import { ltr } from '@/lib/format';
import { space } from '@/theme';

/** Honest waiting state. Polls /me every 15 s (see useMe) and opens the app as soon as the rep approves. */
export default function Pending() {
  const { me, query } = useMe(); const { c } = useTheme();
  return (
    <Screen onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <View style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.xxl }}>
        <Icon name="approve" size={64} color={c.primary} />
        <Text variant="title" align="center" accessibilityRole="header">وصل طلبك</Text>
        <Text color="muted" align="center">طلب انضمام {me?.fullName} عند مندوب الفرع، برقم الجوال {ltr(me?.phone)}. سيراجعه المندوب ويقرر. سيفتح التطبيق تلقائيًا عند الموافقة، أو اسحب الشاشة للتحديث.</Text>
      </View>
      <Button variant="secondary" label="تحديث الآن" icon="retry" onPress={() => query.refetch()} busy={query.isRefetching} />
      <Text variant="caption" color="muted" align="center">إن سجّلت الخروج قبل الموافقة فستحتاج إلى إرسال طلب جديد.</Text>
      <Button variant="text" label="تسجيل الخروج" icon="logout" onPress={() => signOutEverywhere()} />
    </Screen>
  );
}
