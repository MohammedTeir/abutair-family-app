import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { GOVERNORATE_LABELS, LIVING_STATUS_LABELS, NEED_LABELS, type HouseholdStatus } from '@abutair/shared';
import { Card } from '@/components/ui';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const G = GOVERNORATE_LABELS as Record<string, string>; const S = LIVING_STATUS_LABELS as Record<string, string>; const N = NEED_LABELS as Record<string, string>;
export const statusLine = (s: HouseholdStatus) => [S[s.status], [G[s.governorate], s.area].filter(Boolean).join('، ')].join(' · ');
export const needsLine = (s: HouseholdStatus) => (s.needs.length ? s.needs.map((n) => N[n]).join('، ') : 'لا احتياجات مسجلة');

/** D23: the household's living status and needs. Shown to the household and to committees; edited by head or rep. */
export function StatusCard({ householdId, canEdit }: { householdId: string; canEdit: boolean }) {
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['status', householdId], queryFn: () => api<HouseholdStatus | null>(`/households/${householdId}/status`) });
  if (q.isLoading || q.isError) return null;
  const s = q.data;
  const edit = () => router.push({ pathname: '/household/status', params: { id: householdId } });
  return (
    <Card style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="tent" color={c.primary} /><Text variant="heading" accessibilityRole="header">السكن والاحتياجات</Text>
      </View>
      {s ? (
        <>
          <Text>{statusLine(s)}</Text>
          <Text color="muted">الاحتياجات: {needsLine(s)}</Text>
          {s.note ? <Text variant="caption" color="muted">{s.note}</Text> : null}
          <Text variant="caption" color="muted">آخر تحديث {relativeTime(s.updatedAt)}{s.updatedByName ? ` · ${s.updatedByName}` : ''}</Text>
        </>
      ) : <Text color="muted">{canEdit ? 'لم تُسجَّل الحالة بعد. سجّلها ليعرف مندوب الفرع واللجنة أين أنتم وما تحتاجون.' : 'لم تُسجَّل الحالة بعد.'}</Text>}
      {canEdit ? <Button variant="secondary" icon="edit" label={s ? 'تحديث الحالة' : 'تسجيل الحالة'} onPress={edit} /> : null}
      <Text variant="caption" color="muted">المنطقة فقط بلا عنوان تفصيلي. تراها الأسرة ومندوب الفرع واللجنة.</Text>
    </Card>
  );
}
