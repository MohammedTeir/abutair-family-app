import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AID_KIND_LABELS, AID_REQUEST_STATUS_LABELS, AID_REQUEST_TYPE_LABELS, RECIPIENT_STATUS_LABELS, type MyAid } from '@abutair/shared';
import { Card } from '@/components/ui';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const K = AID_KIND_LABELS as Record<string, string>;
/** D32/D34: the household's distributions and (for the head) aid requests. */
export function MyAidCard({ isHead }: { isHead: boolean }) {
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['my-aid'], queryFn: () => api<MyAid>('/my-aid') });
  if (q.isLoading || q.isError || !q.data) return null;
  const { campaigns, requests } = q.data;
  const upcoming = campaigns.filter((x) => x.status === 'pending' && x.campaignStatus === 'open');
  return (
    <Card style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="parcel" color={c.primary} /><Text variant="heading" accessibilityRole="header">المساعدات</Text></View>
      {upcoming.map((x) => <Text key={x.id}>موعد: {K[x.kind] ?? x.kind} · {x.title} · {formatDate(x.date)}{x.place ? ` · ${x.place}` : ''}</Text>)}
      {campaigns.filter((x) => !upcoming.includes(x)).slice(0, 5).map((x) => <Text key={x.id} variant="caption" color="muted">{x.title} · {formatDate(x.date)} · {RECIPIENT_STATUS_LABELS[x.status]}</Text>)}
      {!campaigns.length ? <Text color="muted">لا توزيعات مسجلة لأسرتكم بعد.</Text> : null}
      {isHead ? (
        <>
          {requests.slice(0, 5).map((r) => (
            <View key={r.id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.xs }}>
              <Text>{AID_REQUEST_TYPE_LABELS[r.type]} · {AID_REQUEST_STATUS_LABELS[r.status]}</Text>
              {r.response ? <Text variant="caption" color="muted">الرد: {r.response}</Text> : null}
            </View>
          ))}
          <Button variant="secondary" icon="aid" label="طلب مساعدة" onPress={() => router.push('/household/aid-request')} />
        </>
      ) : null}
    </Card>
  );
}
