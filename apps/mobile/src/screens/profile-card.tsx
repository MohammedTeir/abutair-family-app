import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { WAR_DAMAGE_LABELS, type HouseholdProfile } from '@abutair/shared';
import { Card, Notice } from '@/components/ui';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

export const PRIORITY_LABELS: Record<number, string> = { 1: 'أولوية 1 — عاجلة جدًا', 2: 'أولوية 2 — عاجلة', 3: 'أولوية 3 — متوسطة', 4: 'أولوية 4 — منخفضة', 5: 'أولوية 5 — عادية' };

/** D31: contact, origin, damage; plus priority and admin notes for admins. */
export function ProfileCard({ householdId, canEdit, canSetPriority }: { householdId: string; canEdit: boolean; canSetPriority: boolean }) {
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['profile', householdId], queryFn: () => api<HouseholdProfile>(`/households/${householdId}/profile`) });
  if (q.isLoading || q.isError || !q.data) return null;
  const p = q.data; const ad = p.admin;
  const empty = !p.phonePrimary && !p.originArea && !p.warDamage && !p.abroadCountry && !p.landmark;
  return (
    <Card style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="phone" color={c.primary} size={20} /><Text variant="label" accessibilityRole="header" style={{ flex: 1 }}>بيانات التواصل والبيت</Text>
        {canEdit ? <Button variant="text" compact label={empty ? 'إضافة' : 'تعديل'} onPress={() => router.push({ pathname: '/household/profile', params: { id: householdId } })} /> : null}
      </View>
      {p.needsReview ? <Notice icon="alert" text="بيانات منقولة من النظام القديم، تحتاج تأكيدًا من المندوب." /> : null}
      {empty ? <Text color="muted">{canEdit ? 'لم تُسجَّل بعد. أضف رقم تواصل ليصل إليكم المندوب.' : 'لم تُسجَّل بعد.'}</Text> : (
        <>
          {p.phonePrimary ? <Text>الهاتف: <Text style={{ writingDirection: 'ltr' }} selectable>{p.phonePrimary}</Text>{p.phoneSecondary ? <Text> · بديل: <Text style={{ writingDirection: 'ltr' }} selectable>{p.phoneSecondary}</Text></Text> : null}</Text> : null}
          {p.originArea ? <Text>المنطقة الأصلية: {p.originArea}</Text> : null}
          {p.landmark ? <Text>أقرب معلم: {p.landmark}</Text> : null}
          {p.abroadCountry ? <Text>دولة الاغتراب: {p.abroadCountry}</Text> : null}
          {p.warDamage ? <Text>البيت: {WAR_DAMAGE_LABELS[p.warDamage]}</Text> : null}
        </>
      )}
      {ad ? (
        <View style={{ gap: space.xs, borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.sm, marginTop: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="flag" color={c.accent} size={20} /><Text variant="label" style={{ flex: 1 }}>للمشرفين فقط</Text>{canSetPriority ? <Button variant="text" compact label="الأولوية والملاحظات" onPress={() => router.push({ pathname: '/admin/priority', params: { id: householdId } })} /> : null}</View>
          <Text>{ad.priority ? PRIORITY_LABELS[ad.priority] : 'لم تُحدَّد الأولوية'}</Text>
          <Text variant="caption" color="muted">{`الأولوية المقترحة ${ad.suggested.priority}. ${ad.suggested.reasons.length ? `الأسباب: ${ad.suggested.reasons.join('، ')}.` : 'لا عوامل مسجلة.'}`}</Text>
          {ad.adminNotes ? <Text variant="caption">ملاحظات: {ad.adminNotes}</Text> : null}
        </View>
      ) : null}
    </Card>
  );
}
