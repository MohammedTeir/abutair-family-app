import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportRow } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, Chip, ChipRow, EmptyState, ErrorState, Notice, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/hooks/use-me';
import { space } from '@/theme';

type Action = 'dismiss' | 'remove_message' | 'block_user';
const DONE: Record<Action, string> = { dismiss: 'أُغلق البلاغ', remove_message: 'حُذفت الرسالة', block_user: 'حُذفت الرسالة وأُوقف الحساب' };

/** Chat reports: the high committee reviews each one and acts (App Store guideline 1.2). Every decision is audited. */
export default function Reports() {
  const { c } = useTheme(); const { me } = useMe(); const qc = useQueryClient(); const [status, setStatus] = useState<'open' | 'closed'>('open');
  const q = useQuery({ queryKey: ['admin', 'reports', status], queryFn: () => api<ReportRow[]>(`/admin/reports?status=${status}`) });
  const decide = useMutation({
    mutationFn: ({ id, action }: { id: string; action: Action }) => api(`/admin/reports/${id}/decide`, { body: { action } }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['admin', 'reports'] }); toast(DONE[v.action]); },
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  const confirm = (r: ReportRow, action: Action) => {
    if (action === 'dismiss') return decide.mutate({ id: r.id, action });
    const title = action === 'block_user' ? `إيقاف حساب ${r.reportedName ?? 'المرسل'}؟` : 'حذف الرسالة؟';
    const body = action === 'block_user' ? 'تُحذف الرسالة ويُسجَّل خروجه من كل الأجهزة. يمكن إعادة تفعيله من «المستخدمون والصلاحيات».' : 'تختفي الرسالة عند الجميع ولا يمكن استرجاعها.';
    Alert.alert(title, body, [{ text: 'إلغاء', style: 'cancel' }, { text: action === 'block_user' ? 'إيقاف' : 'حذف', style: 'destructive', onPress: () => decide.mutate({ id: r.id, action }) }]);
  };
  const busy = (id: string, a: Action) => decide.isPending && decide.variables?.id === id && decide.variables.action === a;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <ChipRow>
        <Chip label="بانتظار المراجعة" selected={status === 'open'} onPress={() => setStatus('open')} />
        <Chip label="تمت مراجعتها" selected={status === 'closed'} onPress={() => setStatus('closed')} />
      </ChipRow>
      {q.isLoading ? <SkeletonList count={3} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? (
        <EmptyState icon="report" title={status === 'open' ? 'لا بلاغات بانتظار المراجعة' : 'لا بلاغات مغلقة'} body={status === 'open' ? 'تظهر هنا البلاغات التي يرسلها أفراد العائلة عن رسائل مسيئة.' : undefined} />
      ) : (
        <>
          {status === 'open' ? <Notice icon="audit" text="كل قرار يُسجّل باسمك في سجل التدقيق." /> : null}
          {q.data!.map((r) => (
            <Card key={r.id} style={{ gap: space.xs }}>
              <Text variant="caption" color="muted">{formatDate(r.createdAt)} {formatTime(r.createdAt)} · من {r.reporterName}</Text>
              <Text variant="heading">{r.reportedName ? `عن: ${r.reportedName}` : 'عن مستخدم'}</Text>
              {r.messageId ? (
                <View accessible accessibilityLabel={r.messageDeleted ? 'الرسالة محذوفة' : `نص الرسالة: ${r.messageBody ?? ''}`} style={{ borderStartWidth: 3, borderColor: c.accent, paddingStart: space.sm }}>
                  <Text color={r.messageDeleted ? 'muted' : 'text'}>{r.messageDeleted ? 'الرسالة محذوفة' : `«${r.messageBody}»`}</Text>
                </View>
              ) : null}
              <Text color="muted">السبب: {r.reason}</Text>
              {status === 'open' ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {r.messageId && !r.messageDeleted ? <Button compact variant="secondary" icon="delete" label="حذف الرسالة" busy={busy(r.id, 'remove_message')} disabled={decide.isPending} onPress={() => confirm(r, 'remove_message')} /> : null}
                  {r.reportedUserId && r.reportedUserId !== me?.id ? <Button compact variant="destructive" icon="lock" label="إيقاف الحساب" busy={busy(r.id, 'block_user')} disabled={decide.isPending} onPress={() => confirm(r, 'block_user')} /> : null}
                  <Button compact variant="text" label="لا مخالفة، أغلق" busy={busy(r.id, 'dismiss')} disabled={decide.isPending} onPress={() => confirm(r, 'dismiss')} />
                </View>
              ) : null}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
