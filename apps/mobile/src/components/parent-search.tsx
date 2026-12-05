// D48: search the registry for a father (men only) or a mother (women only). Each result names the person's father and grandfather
// and the branch, plus birth year and vital status for reps, so two men with the same name can be told apart.
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { ParentCandidate } from '@abutair/shared';
import { Field } from './field';
import { EmptyState, ErrorState, ListRow, SkeletonList } from './ui';
import { api, errorMessage } from '@/lib/api';

const VITAL: Record<string, string> = { alive: 'على قيد الحياة', deceased: 'متوفى', martyr: 'شهيد' };
const VITAL_F: Record<string, string> = { alive: 'على قيد الحياة', deceased: 'متوفاة', martyr: 'شهيدة' };

/** "ابن محمد بن أحمد" / "بنت محمد بن أحمد": the lineage line under a name. */
export function lineageLine(p: Pick<ParentCandidate, 'fatherName' | 'grandfatherName' | 'greatGrandfatherName'>, gender: 'm' | 'f') {
  if (!p.fatherName) return null;
  return `${gender === 'm' ? 'ابن' : 'بنت'} ${p.fatherName}${p.grandfatherName ? ` بن ${p.grandfatherName}` : ''}${p.grandfatherName && p.greatGrandfatherName ? ` بن ${p.greatGrandfatherName}` : ''}`;
}

export function candidateSubtitle(p: ParentCandidate, gender: 'm' | 'f') {
  return [lineageLine(p, gender), p.branchName, p.birthYear ? `مواليد ${p.birthYear}` : null, p.vitalStatus ? (gender === 'm' ? VITAL : VITAL_F)[p.vitalStatus] : null]
    .filter(Boolean).join(' · ') || 'لا تفاصيل أخرى في السجل';
}

/** "خالد ← ابن محمد ← ابن أحمد" for a father; "خالد ← أمه فاطمة بنت علي" for a mother. */
export function chainPreview(child: { name: string; gender: 'm' | 'f' }, role: 'father' | 'mother', p: Pick<ParentCandidate, 'fullName' | 'fatherName' | 'grandfatherName' | 'greatGrandfatherName'>) {
  if (role === 'father') {
    return [child.name, `${child.gender === 'm' ? 'ابن' : 'بنت'} ${p.fullName}`, p.fatherName ? `ابن ${p.fatherName}` : null, p.fatherName && p.grandfatherName ? `ابن ${p.grandfatherName}` : null, p.fatherName && p.grandfatherName && p.greatGrandfatherName ? `ابن ${p.greatGrandfatherName}` : null].filter(Boolean).join(' ← ');
  }
  return `${child.name} ← ${child.gender === 'm' ? 'أمه' : 'أمها'} ${p.fullName}${p.fatherName ? ` بنت ${p.fatherName}` : ''}`;
}

export function ParentSearch({ gender, path, q, onChangeQ, onPick, excludeId }: {
  gender: 'm' | 'f'; path: '/admin/parent-search' | '/parent-candidates'; q: string; onChangeQ: (q: string) => void;
  onPick: (p: ParentCandidate) => void; excludeId?: string;
}) {
  const term = q.trim();
  const search = useQuery({ queryKey: ['parent-search', path, gender, term], queryFn: () => api<ParentCandidate[]>(`${path}?gender=${gender}&q=${encodeURIComponent(term)}`), enabled: term.length >= 2 });
  const rows = (search.data ?? []).filter((p) => p.id !== excludeId);
  return (
    <>
      <Field label={gender === 'm' ? 'ابحث عن الأب بالاسم' : 'ابحث عن الأم بالاسم'} value={q} onChangeText={onChangeQ} returnKeyType="search" placeholder="اكتب جزءًا من الاسم" testID="parent-search" />
      {term.length < 2 ? null
        : search.isLoading ? <SkeletonList count={3} />
        : search.isError ? <ErrorState message={errorMessage(search.error)} onRetry={() => search.refetch()} />
        : rows.length === 0 ? <EmptyState icon="search" title="لا نتائج في السجل" body="جرّب جزءًا آخر من الاسم. إن لم يكن مسجلًا فأضفه من الأسفل." />
        : <View>{rows.map((p) => <ListRow key={p.id} title={p.fullName} subtitle={candidateSubtitle(p, gender)} onPress={() => onPick(p)} label={`${p.fullName}، ${candidateSubtitle(p, gender)}`} />)}</View>}
    </>
  );
}
