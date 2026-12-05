import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { ROLE_LABELS } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, ListRow, SectionTitle, Avatar } from '@/components/ui';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { registerPush } from '@/lib/push';
import { signOutEverywhere } from '@/lib/signout';
import { toast } from '@/components/toast';
import { space } from '@/theme';

// Owner to provide real URLs before release (store requirement). Placeholders point to the repo docs.
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? '';
const SUPPORT_URL = process.env.EXPO_PUBLIC_SUPPORT_URL ?? '';

export default function Account() {
  const { me } = useMe(); const { c } = useTheme(); const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={me?.fullName ?? 'ع'} size={56} />
        <View style={{ flex: 1 }}>
          <Text variant="heading">{me?.fullName ?? '—'}</Text>
          <Text variant="caption" color="muted">{me ? ROLE_LABELS[me.role] : ''}{me?.branchName ? ` · ${me.branchName}` : ''}</Text>
          <Text variant="caption" color="muted" style={{ writingDirection: 'ltr' }}>{me?.phone}</Text>
        </View>
      </Card>
      <SectionTitle>الإعدادات</SectionTitle>
      <ListRow icon="bell" title="الإشعارات" subtitle="إعلانات العائلة والرسائل" onPress={async () => { const ok = await registerPush(true); toast(ok ? 'الإشعارات مفعّلة' : 'الإشعارات غير مفعّلة. يمكنك تفعيلها من إعدادات الجهاز.'); if (!ok) Linking.openSettings(); }} />
      <ListRow icon="inbox" title="صندوق الإشعارات" subtitle="مواعيد التوزيع وردود الطلبات" onPress={() => router.push('/notifications')} />
      <ListRow icon="lock" title="الدخول من جهاز جديد" subtitle="رمز لمرة واحدة، بدون رسائل نصية" onPress={() => router.push('/account/device-code')} />
      <ListRow icon="audit" title="طلباتي" subtitle="طلبات التعديل وحالتها" onPress={() => router.push('/account/requests')} />
      <SectionTitle>الخصوصية والدعم</SectionTitle>
      <ListRow icon="lock" title="سياسة الخصوصية" subtitle={PRIVACY_URL ? undefined : 'سيُضاف الرابط قبل النشر'} onPress={PRIVACY_URL ? () => Linking.openURL(PRIVACY_URL) : undefined} />
      <ListRow icon="phone" title="الدعم والتواصل" subtitle={SUPPORT_URL ? undefined : 'سيُضاف الرابط قبل النشر'} onPress={SUPPORT_URL ? () => Linking.openURL(SUPPORT_URL) : undefined} />
      <View style={{ height: space.lg }} />
      <Button variant="secondary" icon="logout" label="تسجيل الخروج" busy={busy} onPress={async () => { setBusy(true); await signOutEverywhere(); }} />
      <Button variant="text" icon="delete" label="حذف حسابي" onPress={() => router.push('/account/delete')} />
      <Text variant="caption" color="muted" align="center">الإصدار 1.0.0</Text>
      <View style={{ height: 1, backgroundColor: c.hairline }} />
    </Screen>
  );
}
