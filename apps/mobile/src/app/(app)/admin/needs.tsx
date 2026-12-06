import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AGE_BANDS, AGE_BAND_LABELS, GOVERNORATES, GOVERNORATE_LABELS, NEEDS, NEED_LABELS, type NeedsSummary } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Chip, ChipRow, EmptyState, ErrorState, ListRow, Notice, SectionTitle, SkeletonList, StatTile } from '@/components/ui';
import { statusLine, needsLine } from '@/screens/status-card';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { space } from '@/theme';

/** D23: where households are and what they need, by area and need. Committees: all; branch rep: own branch. */
export default function Needs() {
  const [gov, setGov] = useState<string | null>(null); const [need, setNeed] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin', 'needs', gov, need], queryFn: () => api<NeedsSummary>(`/admin/needs?${new URLSearchParams({ ...(gov ? { governorate: gov } : {}), ...(need ? { need } : {}) })}`) });
  const d = q.data;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <SkeletonList /> : q.isError || !d ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <StatTile value={d.reported} label="أسرة سجّلت حالتها" />
            <StatTile value={d.totalHouseholds - d.reported} label="لم تسجّل بعد" tone={d.totalHouseholds - d.reported ? 'warning' : undefined} />
            <StatTile value={(d.byStatus.tent ?? 0) + (d.byStatus.shelter ?? 0)} label="في خيمة أو مركز إيواء" tone="accent" />
          </View>
          <SectionTitle>{gov || need ? 'الأطفال في الأسر المعروضة' : 'الأطفال حسب العمر'}</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {AGE_BANDS.map((b) => <StatTile key={b} value={d.childrenByAge[b] ?? 0} label={AGE_BAND_LABELS[b]} />)}
            <StatTile value={d.pregnant} label="حوامل مسجلات" />
            <StatTile value={d.nursing ?? 0} label="مرضعات" />
            {d.pregnancyOverdue ? <StatTile value={d.pregnancyOverdue} label="تجاوزن موعد الولادة: سجّلوا المواليد" tone="warning" /> : null}
          </View>
          <Text variant="caption" color="muted">من تواريخ الميلاد المسجلة. يفيد في الحليب والحفاضات والقرطاسية.</Text>
          <SectionTitle>حسب الحاجة</SectionTitle>
          <View style={{ marginHorizontal: -space.lg }}><ChipRow>
            <Chip label="الكل" selected={!need} onPress={() => setNeed(null)} />
            {NEEDS.map((n) => <Chip key={n} label={`${NEED_LABELS[n]} (${d.byNeed[n] ?? 0})`} selected={need === n} onPress={() => setNeed(need === n ? null : n)} />)}
          </ChipRow></View>
          <SectionTitle>حسب المحافظة</SectionTitle>
          <View style={{ marginHorizontal: -space.lg }}><ChipRow>
            <Chip label="الكل" selected={!gov} onPress={() => setGov(null)} />
            {GOVERNORATES.map((g) => <Chip key={g} label={`${GOVERNORATE_LABELS[g]} (${d.byGovernorate[g] ?? 0})`} selected={gov === g} onPress={() => setGov(gov === g ? null : g)} />)}
          </ChipRow></View>
          <SectionTitle>{`الأسر (${d.rows.length})`}</SectionTitle>
          {d.rows.length ? d.rows.map((r) => (
            <ListRow key={r.householdId} icon="aid" title={r.headName ?? 'أسرة'} subtitle={`${r.branchName} · ${statusLine(r)}\n${needsLine(r)} · ${relativeTime(r.updatedAt)}`} onPress={() => router.push(`/household/${r.householdId}`)} />
          )) : <EmptyState icon="aid" title={d.reported ? 'لا أسر بهذا التصفية' : 'لم تسجّل أي أسرة حالتها بعد'} body={d.reported ? 'غيّر التصفية لعرض أسر أخرى.' : 'يسجّلها رب الأسرة من أسرتي، أو مندوب الفرع من صفحة الأسرة.'} />}
          <Notice text="كل فتح لهذه اللوحة يُسجَّل في سجل التدقيق." />
          <Text variant="caption" color="muted">المنطقة فقط بلا عناوين. للتصدير إلى جدول: الإدارة ← تصدير البيانات.</Text>
        </>
      )}
    </Screen>
  );
}
