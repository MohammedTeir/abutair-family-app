import { View, Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrphanDetail } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Badge, Card, EmptyState, ErrorState, Notice, SectionTitle, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { FREQ, ORPHAN_KIND } from '@/lib/labels';
import { useMe } from '@/hooks/use-me';
import { space } from '@/theme';
import { OrphanFileCard } from '@/screens/orphan-file-card';

export default function OrphanFile() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'orphan', id], queryFn: () => api<OrphanDetail>(`/admin/orphans/${id}`) });
  const canEdit = me?.role === 'high_committee' || me?.role === 'orphans_committee';
  const end = useMutation({
    mutationFn: (sid: string) => api(`/admin/sponsorships/${sid}`, { method: 'PATCH', body: { status: 'ended' } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin'] }); toast('أُنهيت الكفالة'); },
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  const o = q.data;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList count={3} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <Text variant="title" accessibilityRole="header">{o!.fullName}</Text>
          <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
            <Badge kind={o!.kind === 'both' ? 'orphan_both' : 'orphan'} text={ORPHAN_KIND[o!.kind]} />
            <Badge kind={o!.sponsored ? 'sponsored' : 'unsponsored'} />
          </View>
          <Text color="muted">{o!.age} سنة · مواليد {formatDate(o!.birthDate)} · {o!.branchName}</Text>
          <Notice text="ملف اليتيم يراه المشرفون فقط، وكل فتح له مسجّل في سجل التدقيق." />
          <SectionTitle action={canEdit ? <Button compact variant="text" icon="edit" label={o!.care ? 'تعديل' : 'إضافة'} onPress={() => router.push({ pathname: '/admin/care', params: { id, name: o!.care?.providerName ?? '', relation: o!.care?.providerRelation ?? '', notes: o!.care?.notes ?? '' } })} /> : undefined}>المعيل</SectionTitle>
          {o!.care ? (
            <Card style={{ gap: 2 }}>
              <Text variant="heading">{o!.providerName ?? o!.care.providerName ?? '—'}</Text>
              {o!.care.providerRelation ? <Text color="muted">الصلة: {o!.care.providerRelation}</Text> : null}
              {o!.care.notes ? <Text color="muted">{o!.care.notes}</Text> : null}
            </Card>
          ) : <Text color="muted">لا معيل مسجّل بعد.</Text>}
          {canEdit ? <OrphanFileCard id={id} /> : null}
          <SectionTitle action={canEdit ? <Button compact variant="text" icon="add" label="كفالة" onPress={() => router.push({ pathname: '/admin/sponsorship-new', params: { orphanId: id } })} /> : undefined}>الكفالات</SectionTitle>
          {o!.sponsorships.length === 0 ? <EmptyState icon="unsponsored" title="لا كفالات مسجّلة" body={canEdit ? 'أضف كفالة عند توفر كافل.' : undefined} /> : o!.sponsorships.map((s) => (
            <Card key={s.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
                <Text variant="heading" style={{ flex: 1 }}>{s.sponsorName}</Text>
                <Badge kind={s.status === 'active' ? 'sponsored' : 'adminOnly'} text={s.status === 'active' ? 'فعّالة' : 'منتهية'} />
              </View>
              <Text>{formatMoney(s.amountMinor, s.currency)} · {FREQ[s.frequency]}</Text>
              <Text variant="caption" color="muted">من {formatDate(s.startDate)}{s.endDate ? ` إلى ${formatDate(s.endDate)}` : ' · بلا تاريخ نهاية'}</Text>
              {canEdit && s.status === 'active' ? (
                <Button compact variant="text" label="إنهاء الكفالة" busy={end.isPending && end.variables === s.id}
                  onPress={() => Alert.alert('إنهاء الكفالة؟', 'ستبقى في السجل كمنتهية.', [{ text: 'إلغاء', style: 'cancel' }, { text: 'إنهاء', style: 'destructive', onPress: () => end.mutate(s.id) }])} />
              ) : null}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
