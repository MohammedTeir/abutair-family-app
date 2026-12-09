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
import { font, space } from '@/theme';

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
        <Icon name="tent" color={c.primary} size={20} />
        <Text variant="label" accessibilityRole="header" style={{ flex: 1 }}>{s ? statusLine(s) : 'السكن والاحتياجات'}</Text>
        {canEdit ? <Button variant="text" compact label={s ? 'تحديث' : 'تسجيل'} onPress={edit} /> : null}
      </View>
      {s ? (
        <>
          {s.needs.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }} accessible accessibilityLabel={`الاحتياجات: ${needsLine(s)}`}>
              {s.needs.map((n) => <View key={n} style={{ backgroundColor: c.warning + '17', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}><Text variant="caption" style={{ color: c.warning, fontFamily: font.medium }}>{N[n]}</Text></View>)}
            </View>
          ) : <Text variant="caption" color="muted">لا احتياجات مسجلة</Text>}
          {s.note ? <Text variant="caption" color="muted">{s.note}</Text> : null}
          <Text variant="caption" color="muted">آخر تحديث {relativeTime(s.updatedAt)}{s.updatedByName ? ` · ${s.updatedByName}` : ''} · المنطقة فقط، يراها المندوب واللجنة</Text>
        </>
      ) : <Text color="muted">{canEdit ? 'لم تُسجَّل الحالة بعد. سجّلها ليعرف مندوب الفرع واللجنة أين أنتم وما تحتاجون.' : 'لم تُسجَّل الحالة بعد.'}</Text>}
    </Card>
  );
}
