import { View } from 'react-native';
import { router } from 'expo-router';
import type { HouseholdDetail, PersonCard } from '@abutair/shared';
import { ageOn, isOrphan } from '@abutair/shared';
import { Text } from '@/components/text';
import { Avatar, Badge, Group, GroupRow, GroupTitle, Notice } from '@/components/ui';
import { RELATION } from '@/lib/labels';
import { countAr, HOUSES, PEOPLE, todayIso, YEARS } from '@/lib/format';
import { space } from '@/theme';

export function PersonBadges({ p }: { p: PersonCard }) {
  const b: React.ReactNode[] = [];
  if (p.vitalStatus === 'martyr') b.push(<Badge key="m" kind="martyr" />);
  if (p.vitalStatus === 'deceased') b.push(<Badge key="d" kind="deceased" />);
  if (p.isWidow) b.push(<Badge key="w" kind="widow" />);
  if (p.orphanKind === 'both') b.push(<Badge key="o" kind="orphan_both" />);
  else if (p.orphanKind === 'father') b.push(<Badge key="o" kind="orphan" />);
  else if (p.orphanKind === 'mother') b.push(<Badge key="o" kind="orphan_mother" />);
  if (isOrphan(p.orphanKind) && p.sponsored !== null) b.push(<Badge key="s" kind={p.sponsored ? 'sponsored' : 'unsponsored'} />);
  if (!p.isFamilyMember) b.push(<Badge key="x" kind="outside" />);
  return b.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{b}</View> : null;
}

function personSub(p: PersonCard): string {
  const age = p.birthDate && p.vitalStatus === 'alive' ? ageOn(p.birthDate, todayIso()) : null;
  return [p.relation ? RELATION[p.relation] : null, age !== null ? (age < 1 ? 'أقل من سنة' : countAr(age, YEARS)) : null].filter(Boolean).join(' · ');
}
function PersonLine({ p }: { p: PersonCard }) {
  return <GroupRow title={p.fullName} subtitle={personSub(p) || undefined} leading={<Avatar name={p.fullName} size={36} />} badges={<PersonBadges p={p} />} onPress={() => router.push(`/person/${p.id}`)} />;
}

/** D80: one household. A header (branch, name, how many), an optional slot (the living status), then the head and one
 *  "بيت" per wife with her children (polygamy, DESIGN D4), then others; each group is one card of rows. */
export function HouseholdView({ h, top }: { h: HouseholdDetail; top?: React.ReactNode }) {
  const count = (h.head ? 1 : 0) + h.houses.reduce((n, ho) => n + ho.members.length, 0) + h.others.length;
  const name = h.head ? `أسرة ${h.head.fullName.split(' ').slice(0, 2).join(' ')}` : 'الأسرة';
  return (
    <View style={{ gap: space.sm }}>
      <View>
        <Text variant="caption" color="muted">{h.branchName}</Text>
        <Text variant="display" accessibilityRole="header" numberOfLines={2}>{name}</Text>
        <Text variant="caption" color="muted">{[countAr(count, PEOPLE), h.houses.length ? countAr(h.houses.length, HOUSES) : null].filter(Boolean).join(' · ')}</Text>
      </View>
      {h.detailLevel === 'names' ? <Notice text="تظهر لك الأسماء فقط. التفاصيل لأفراد الأسرة ومندوب الفرع واللجنة." /> : null}
      {top}
      {h.head ? <><GroupTitle>رب الأسرة</GroupTitle><Group><PersonLine p={h.head} /></Group></> : null}
      {h.houses.map((ho, i) => (
        <View key={ho.id} style={{ gap: space.sm }}>
          <GroupTitle>{h.houses.length > 1 ? `بيت ${ho.motherName ?? `الزوجة ${i + 1}`}` : `البيت: ${ho.motherName ?? '—'}`}</GroupTitle>
          {ho.members.length === 0 ? <Text color="muted">لا أفراد مسجلون في هذا البيت.</Text> : <Group>{ho.members.map((p) => <PersonLine key={p.id} p={p} />)}</Group>}
        </View>
      ))}
      {h.others.length ? <><GroupTitle>أفراد آخرون</GroupTitle><Group>{h.others.map((p) => <PersonLine key={p.id} p={p} />)}</Group></> : null}
    </View>
  );
}
