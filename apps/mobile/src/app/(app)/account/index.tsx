import { useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import * as Application from 'expo-application';
import { useQueryClient } from '@tanstack/react-query';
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
import { api, errorMessage } from '@/lib/api';
import { pickImage, uploadImage } from '@/lib/media';
import { usePrefs } from '@/lib/prefs';
import { checkForUpdateNow, selfUpdateEnabled } from '@/lib/self-update';
import { ChatStylePicker } from '@/components/chat/style-picker';
import { space } from '@/theme';

// Owner to provide real URLs before release (store requirement). Placeholders point to the repo docs.
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? '';
const SUPPORT_URL = process.env.EXPO_PUBLIC_SUPPORT_URL ?? '';

export default function Account() {
  const { me } = useMe(); const { c } = useTheme(); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const [photoBusy, setPhotoBusy] = useState(false);
  const { dataSaver, setDataSaver } = usePrefs();
  const [checking, setChecking] = useState(false);
  async function checkUpdate() {
    if (checking) return;
    setChecking(true);
    const r = await checkForUpdateNow().catch(() => 'offline' as const);
    setChecking(false);
    if (r === 'latest') toast('لديك أحدث إصدار');
    else if (r === 'offline') toast('تعذر الفحص. تأكد من الاتصال وحاول مرة أخرى.');
    else if (r === 'available') toast('يوجد تحديث جديد: تجده أسفل الشاشة');
    else if (r === 'busy') toast('التحديث قيد التحميل');
  }
  const refreshMe = () => qc.invalidateQueries({ queryKey: ['me'] });
  async function changePhoto() {
    const uri = await pickImage('avatar');
    if (!uri) return;
    setPhotoBusy(true);
    try { await uploadImage('/me/photo', uri); await refreshMe(); toast('تم تحديث صورتك', { tone: 'ok' }); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setPhotoBusy(false); }
  }
  const [receiptsBusy, setReceiptsBusy] = useState(false);
  async function setReceipts(on: boolean) {
    setReceiptsBusy(true);
    try { await api('/me/chat-settings', { method: 'PUT', body: { readReceipts: on } }); await refreshMe(); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setReceiptsBusy(false); }
  }
  async function removePhoto() {
    setPhotoBusy(true);
    try { await api('/me/photo', { method: 'DELETE' }); await refreshMe(); toast('أُزيلت صورتك'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setPhotoBusy(false); }
  }
  return (
    <Screen>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={me?.fullName ?? 'ع'} size={56} photoId={me?.photoId} />
        <View style={{ flex: 1 }}>
          <Text variant="heading">{me?.fullName ?? '—'}</Text>
          <Text variant="caption" color="muted">{me ? ROLE_LABELS[me.role] : ''}{me?.branchName ? ` · ${me.branchName}` : ''}</Text>
          <Text variant="caption" color="muted" style={{ writingDirection: 'ltr' }}>{me?.phone}</Text>
        </View>
      </Card>
      {me?.photos && me.canHavePhoto ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button variant="secondary" compact icon="edit" label={me.photoId ? 'تغيير صورتي' : 'إضافة صورة'} busy={photoBusy} onPress={changePhoto} testID="photo-change" />
          {me.photoId ? <Button variant="text" compact icon="delete" label="إزالة الصورة" disabled={photoBusy} onPress={removePhoto} /> : null}
        </View>
      ) : null}
      {me?.photos && me.canHavePhoto ? <Text variant="caption" color="muted">تظهر صورتك لأفراد العائلة المسجلين فقط، ويُحذف منها موقع التصوير قبل الرفع.</Text> : null}
      <SectionTitle>الإعدادات</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 }}>
        <View style={{ flex: 1 }}>
          <Text variant="body">توفير البيانات</Text>
          <Text variant="caption" color="muted">لا تُحمَّل الصور إلا عند الضغط عليها</Text>
        </View>
        <Switch value={dataSaver} onValueChange={setDataSaver} accessibilityLabel="توفير البيانات" trackColor={{ true: c.primary, false: c.border }} testID="data-saver" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 }}>
        <View style={{ flex: 1 }}>
          <Text variant="body">إظهار قراءة الرسائل</Text>
          <Text variant="caption" color="muted">في المحادثات الفردية والمجموعات. إذا أوقفتها لا ترى أنت أيضًا من قرأ رسائلك</Text>
        </View>
        <Switch value={!!me?.readReceipts} disabled={receiptsBusy} onValueChange={setReceipts} accessibilityLabel="إظهار قراءة الرسائل" trackColor={{ true: c.primary, false: c.border }} testID="read-receipts" />
      </View>
      <ListRow icon="bell" title="الإشعارات" subtitle="إعلانات العائلة والرسائل" onPress={async () => { const ok = await registerPush(true); toast(ok ? 'الإشعارات مفعّلة' : 'الإشعارات غير مفعّلة. يمكنك تفعيلها من إعدادات الجهاز.'); if (!ok) Linking.openSettings(); }} />
      <ListRow icon="inbox" title="صندوق الإشعارات" subtitle="مواعيد التوزيع وردود الطلبات" onPress={() => router.push('/notifications')} />
      <ListRow icon="audit" title="طلباتي" subtitle="طلبات التعديل وحالتها" onPress={() => router.push('/account/requests')} />
      {selfUpdateEnabled ? (
        <ListRow icon="retry" title="تحقق من التحديثات" subtitle={checking ? 'جارٍ الفحص...' : `الإصدار الحالي ${Application.nativeApplicationVersion ?? ''}`} onPress={checkUpdate} />
      ) : null}
      <SectionTitle>شكل المحادثات</SectionTitle>
      <ChatStylePicker />
      <SectionTitle>الخصوصية والدعم</SectionTitle>
      <ListRow icon="lock" title="سياسة الخصوصية" subtitle={PRIVACY_URL ? undefined : 'سيُضاف الرابط قبل النشر'} onPress={PRIVACY_URL ? () => Linking.openURL(PRIVACY_URL) : undefined} />
      <ListRow icon="phone" title="الدعم والتواصل" subtitle={SUPPORT_URL ? undefined : 'سيُضاف الرابط قبل النشر'} onPress={SUPPORT_URL ? () => Linking.openURL(SUPPORT_URL) : undefined} />
      <View style={{ height: space.lg }} />
      <Button variant="secondary" icon="logout" label="تسجيل الخروج" busy={busy} onPress={async () => { setBusy(true); await signOutEverywhere(); }} />
      <Button variant="text" icon="delete" label="حذف حسابي" onPress={() => router.push('/account/delete')} />
      <Text variant="caption" color="muted" align="center">{`الإصدار ${Application.nativeApplicationVersion ?? '1.0.0'}`}</Text>
      <View style={{ height: 1, backgroundColor: c.hairline }} />
    </Screen>
  );
}
