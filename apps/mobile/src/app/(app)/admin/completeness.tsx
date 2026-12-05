import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Completeness } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Chip, ChipRow, EmptyState, ErrorState, ListRow, SectionTitle, SkeletonList, StatTile } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { space } from '@/theme';

const MISSING: Record<string, string> = { phone: 'رقم هاتف', status: 'حالة السكن', birth: 'تواريخ ميلاد', review: 'بيانات منقولة تحتاج تأكيدًا' };
/** D33: which households lack what, so reps know whom to call. */
export default function CompletenessScreen() {
  const [missing, setMissing] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin', 'completeness', missing], queryFn: () => api<Completeness>(`/admin/completeness${missing ? `?missing=${missing}` : ''}`) });
  const d = q.data;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList /> : q.isError || !d ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : !d.total ? <EmptyState icon="checklist" title="لا أسر في السجل بعد" /> : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <StatTile value={`${Math.round((d.complete / d.total) * 100)}%`} label={`مكتملة (${d.complete} من ${d.total})`} />
            <StatTile value={d.missingPhone} label="بلا رقم هاتف" tone={d.missingPhone ? 'warning' : undefined} />
            <StatTile value={d.missingStatus} label="بلا حالة سكن" tone={d.missingStatus ? 'warning' : undefined} />
            <StatTile value={d.missingBirth} label="ينقصها تاريخ ميلاد" tone={d.missingBirth ? 'warning' : undefined} />
            {d.needsReview ? <StatTile value={d.needsReview} label="تحتاج تأكيدًا" tone="accent" /> : null}
          </View>
          <View style={{ marginHorizontal: -space.lg }}><ChipRow>
            <Chip label="كل الناقص" selected={!missing} onPress={() => setMissing(null)} />
            {Object.entries(MISSING).map(([k, l]) => <Chip key={k} label={l} selected={missing === k} onPress={() => setMissing(k)} />)}
          </ChipRow></View>
          <SectionTitle>{`الأسر (${d.rows.length})`}</SectionTitle>
          {d.rows.length ? d.rows.map((r) => (
            <ListRow key={r.householdId} icon="checklist" title={r.headName ?? 'أسرة'} subtitle={`${r.branchName} · ${r.members} فرد\nينقصها: ${r.missing.map((m) => MISSING[m]).join('، ')}`} onPress={() => router.push(`/household/${r.householdId}`)} />
          )) : <Text color="muted">لا أسر ينقصها هذا.</Text>}
          <Text variant="caption" color="muted">تظهر أول 500 أسرة. اكتمال البيانات يساعد في التوزيع العادل.</Text>
        </>
      )}
    </Screen>
  );
}
