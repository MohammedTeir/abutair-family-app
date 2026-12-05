import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { AID_KIND_LABELS, RECIPIENT_STATUSES, RECIPIENT_STATUS_LABELS, type CampaignDetail, type CampaignRecipient } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, Chip, EmptyState, ErrorState, Notice, SectionTitle, SkeletonList, StatTile } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate, relativeTime } from '@/lib/format';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const K = AID_KIND_LABELS as Record<string, string>;
/** D32: one distribution: who it is for, who received, notify, report, close. */
export default function CampaignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'campaign', id], queryFn: () => api<CampaignDetail>(`/admin/aid/campaigns/${id}`) });
  const [busy, setBusy] = useState<string>(); const [show, setShow] = useState<'all' | 'pending'>('pending');
  const d = q.data;
  const manage = !!d && (me?.role === 'high_committee' || (me?.role === 'branch_rep' && d.branchId === me.branchId));
  const canMark = !!d && d.status === 'open' && (manage || me?.role === 'branch_rep');
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); await qc.invalidateQueries({ queryKey: ['admin'] }); toast(ok); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(undefined); }
  };
  const notify = () => act('notify', async () => { const r = await api<{ households: number; users: number }>(`/admin/aid/campaigns/${id}/notify`, { body: {} }); toast(`أُرسل إلى ${r.users} مستخدم في ${r.households} أسرة`); }, 'تم الإرسال');
  const exportCsv = () => act('export', async () => {
    const csv = await api<string>(`/admin/export?kind=campaign&id=${id}`, { raw: true });
    if (Platform.OS === 'web') return;
    const file = new File(Paths.cache, `abutair-campaign-${id.slice(0, 8)}.csv`); file.create({ overwrite: true }); file.write(csv);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'تقرير الحملة' }); file.delete();
  }, Platform.OS === 'web' ? 'التصدير متاح على الجوال' : 'جاهز');
  const rows = d ? (show === 'pending' ? d.recipients.filter((r) => r.status === 'pending') : d.recipients) : [];
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: d?.title ?? 'الحملة' }} />
      {q.isLoading ? <SkeletonList /> : q.isError || !d ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <Text color="muted">{K[d.kind] ?? d.kind} · {formatDate(d.date)}{d.place ? ` · ${d.place}` : ''} · {d.branchName ?? 'كل الفروع'}</Text>
          {d.notes ? <Text variant="caption">{d.notes}</Text> : null}
          {d.status === 'closed' ? <Notice icon="lock" text="الحملة مغلقة. لا يمكن تعديل الاستلام." /> : null}
          {me?.role === 'branch_rep' && !d.branchId ? <Notice icon="branch" text="حملة لكل الفروع: تظهر لك أسر فرعك فقط، ويمكنك تسجيل استلامها." /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <StatTile value={d.counts.total} label="الأسر" />
            <StatTile value={d.counts.received} label="استلمت" />
            <StatTile value={d.counts.pending} label="لم تستلم بعد" tone={d.counts.pending ? 'warning' : undefined} />
            <StatTile value={d.counts.absent} label="لم تحضر" />
          </View>
          {manage && d.status === 'open' ? (
            <>
              <Button icon="add" label="إضافة أسر بالتصفية" onPress={() => router.push({ pathname: '/admin/campaign-recipients', params: { id, ...(d.branchId ? { branchId: d.branchId } : {}) } })} />
              <Button variant="secondary" icon="bell" label="إشعار الأسر التي لم تستلم" onPress={notify} busy={busy === 'notify'} disabled={!d.counts.pending || !!busy} hint="يصلهم الموعد والمكان في الإشعارات" />
            </>
          ) : null}
          {me?.role === 'high_committee' ? <Button variant="secondary" icon="export" label="تقرير الحملة (CSV)" onPress={exportCsv} busy={busy === 'export'} disabled={!!busy} /> : null}
          {manage ? <Button variant="text" icon={d.status === 'open' ? 'lock' : 'retry'} label={d.status === 'open' ? 'إغلاق الحملة' : 'إعادة فتح الحملة'} onPress={() => act('close', () => api(`/admin/aid/campaigns/${id}`, { method: 'PATCH', body: { status: d.status === 'open' ? 'closed' : 'open' } }), d.status === 'open' ? 'أُغلقت الحملة' : 'أُعيد فتح الحملة')} busy={busy === 'close'} /> : null}

          <SectionTitle>{`الأسر (${rows.length})`}</SectionTitle>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Chip label="لم تستلم بعد" selected={show === 'pending'} onPress={() => setShow('pending')} />
            <Chip label="الكل" selected={show === 'all'} onPress={() => setShow('all')} />
          </View>
          {!d.recipients.length ? <EmptyState icon="parcel" title="لا أسر في الحملة بعد" body={manage ? 'أضف الأسر بالتصفية: المحافظة، السكن، الحاجة، الأولوية.' : 'لم يضف منظم الحملة أسرًا بعد.'} />
            : !rows.length ? <Text color="muted">استلمت كل الأسر أو سُجّل غيابها.</Text>
            : rows.map((r) => <RecipientRow key={r.householdId} r={r} campaignId={id} canMark={canMark} canRemove={manage && d.status === 'open'} />)}
        </>
      )}
    </Screen>
  );
}

function RecipientRow({ r, campaignId, canMark, canRemove }: { r: CampaignRecipient; campaignId: string; canMark: boolean; canRemove: boolean }) {
  const { c } = useTheme(); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const mark = async (status: CampaignRecipient['status']) => {
    if (status === r.status) return;
    setBusy(true);
    try { await api(`/admin/aid/campaigns/${campaignId}/recipients/${r.householdId}`, { method: 'PATCH', body: { status, note: null } }); await qc.invalidateQueries({ queryKey: ['admin'] }); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/admin/aid/campaigns/${campaignId}/recipients/${r.householdId}`, { method: 'DELETE' }); await qc.invalidateQueries({ queryKey: ['admin'] }); toast('حُذفت الأسرة من الحملة'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: space.xs, opacity: busy ? 0.6 : 1, marginBottom: space.sm }}>
      <Text variant="heading" onPress={() => router.push(`/household/${r.householdId}`)} accessibilityRole="link">{r.headName ?? 'أسرة'}</Text>
      <Text variant="caption" color="muted">{r.branchName}{r.priority ? ` · أولوية ${r.priority}` : ''}{r.notifiedAt ? ` · أُشعرت ${relativeTime(r.notifiedAt)}` : ''}{r.markedAt ? ` · سجّلها ${r.markedByName ?? '—'} ${relativeTime(r.markedAt)}` : ''}</Text>
      {canMark ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={`حالة استلام ${r.headName ?? 'الأسرة'}`}>
          {RECIPIENT_STATUSES.map((s) => <Chip key={s} label={RECIPIENT_STATUS_LABELS[s]} selected={r.status === s} onPress={() => mark(s)} />)}
        </View>
      ) : <Text style={{ color: r.status === 'received' ? c.primary : c.muted }}>{RECIPIENT_STATUS_LABELS[r.status]}</Text>}
      {canRemove && r.status === 'pending' ? <Button variant="text" compact icon="delete" label="حذف من الحملة" onPress={remove} disabled={busy} /> : null}
    </Card>
  );
}
