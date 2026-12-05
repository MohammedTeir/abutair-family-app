import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { PrideData } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Avatar, EmptyState, ErrorState, ListRow, SectionTitle, SkeletonList, StatTile } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { EDUCATION } from '@/lib/labels';
import { space } from '@/theme';

/** D24: "فخر العائلة" — Quran memorisers, degrees and tawjihi averages of 90 and above. Only what the registry holds. */
export default function Pride() {
  const q = useQuery({ queryKey: ['pride'], queryFn: () => api<PrideData>('/pride') });
  const d = q.data;
  const empty = d && !d.hafiz.length && !d.graduates.length && !d.tawjihi.length;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: 'فخر العائلة' }} />
      {q.isLoading ? <SkeletonList /> : q.isError || !d ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : empty ? <EmptyState icon="pride" title="لم تُسجّل إنجازات بعد" body="يضيف رب الأسرة إنجازات أفراد أسرته من «أسرتي ← طلب تعديل ← إضافة إنجاز»، ويراجعها مندوب الفرع قبل ظهورها هنا." />
        : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {/* A pride page shows what the family has, not empty categories. */}
              {([[d.counts.hafiz, 'حفظة القرآن'], [d.counts.phd, 'دكتوراه'], [d.counts.master, 'ماجستير'], [d.counts.bachelor + d.counts.diploma, 'بكالوريوس ودبلوم'], [d.counts.tawjihiTop, 'توجيهي 90 فأعلى']] as const)
                .filter(([n]) => n > 0).map(([n, label]) => <StatTile key={label} value={n} label={label} />)}
            </View>
            {d.hafiz.length ? <><SectionTitle>حفظة كتاب الله</SectionTitle>{d.hafiz.map((p) => <ListRow key={p.id} icon="quran" leading={p.photoId ? <Avatar name={p.fullName} size={44} photoId={p.photoId} /> : undefined} title={p.fullName} subtitle={p.branchName ?? undefined} onPress={() => router.push(`/tree/${p.id}`)} />)}</> : null}
            {d.tawjihi.length ? <><SectionTitle>متفوقو الثانوية العامة</SectionTitle>{d.tawjihi.map((p) => <ListRow key={p.id} icon="graduation" leading={p.photoId ? <Avatar name={p.fullName} size={44} photoId={p.photoId} /> : undefined} title={p.fullName} subtitle={`التوجيهي ${p.year} · المعدل ${p.avg}${p.branchName ? ` · ${p.branchName}` : ''}`} onPress={() => router.push(`/tree/${p.id}`)} />)}</> : null}
            {d.graduates.length ? <><SectionTitle>الشهادات الجامعية</SectionTitle>{d.graduates.map((p) => <ListRow key={p.id} icon="pride" leading={p.photoId ? <Avatar name={p.fullName} size={44} photoId={p.photoId} /> : undefined} title={p.fullName} subtitle={[EDUCATION[p.level], p.major, p.branchName].filter(Boolean).join(' · ')} onPress={() => router.push(`/tree/${p.id}`)} />)}</> : null}
            <Text variant="caption" color="muted">تظهر هنا معدلات التوجيهي من 90 فأعلى فقط. لإضافة إنجاز: «أسرتي ← طلب تعديل ← إضافة إنجاز».</Text>
          </>
        )}
    </Screen>
  );
}
