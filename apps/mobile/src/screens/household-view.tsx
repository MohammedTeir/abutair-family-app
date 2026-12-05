import { View } from 'react-native';
import { router } from 'expo-router';
import type { HouseholdDetail, PersonCard } from '@abutair/shared';
import { ageOn, isOrphan } from '@abutair/shared';
import { Text } from '@/components/text';
import { Badge, Card, Notice, SectionTitle } from '@/components/ui';
import { Icon } from '@/components/icon';
import { RELATION } from '@/lib/labels';
import { todayIso } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space, MIN_TOUCH } from '@/theme';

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

function PersonLine({ p }: { p: PersonCard }) {
  const { c } = useTheme();
  const age = p.birthDate ? ageOn(p.birthDate, todayIso()) : null;
  return (
    <Card onPress={() => router.push(`/person/${p.id}`)} label={`${p.fullName}${p.relation ? `، ${RELATION[p.relation]}` : ''}`} style={{ minHeight: MIN_TOUCH, gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name={p.gender === 'f' ? 'widow' : 'provider'} size={20} color={c.muted} />
        <Text variant="heading" style={{ flex: 1 }}>{p.fullName}</Text>
        {age !== null && p.vitalStatus === 'alive' ? <Text variant="caption" color="muted">{age} سنة</Text> : null}
      </View>
      <PersonBadges p={p} />
    </Card>
  );
}

/** One household: head, then one "بيت" per wife with her children (polygamy, DESIGN D4), then others. */
export function HouseholdView({ h }: { h: HouseholdDetail }) {
  return (
    <View style={{ gap: space.md }}>
      <Text variant="caption" color="muted">{h.branchName}</Text>
      {h.detailLevel === 'names' ? <Notice text="تظهر لك الأسماء فقط. التفاصيل لأفراد الأسرة ومندوب الفرع واللجنة." /> : null}
      {h.head ? <><SectionTitle>رب الأسرة</SectionTitle><PersonLine p={h.head} /></> : null}
      {h.houses.map((ho, i) => (
        <View key={ho.id} style={{ gap: space.sm }}>
          <SectionTitle>{h.houses.length > 1 ? `بيت ${ho.motherName ?? `الزوجة ${i + 1}`}` : `البيت: ${ho.motherName ?? '—'}`}</SectionTitle>
          {ho.members.length === 0 ? <Text color="muted">لا أفراد مسجلون في هذا البيت.</Text> : ho.members.map((p) => <PersonLine key={p.id} p={p} />)}
        </View>
      ))}
      {h.others.length ? <><SectionTitle>أفراد آخرون</SectionTitle>{h.others.map((p) => <PersonLine key={p.id} p={p} />)}</> : null}
    </View>
  );
}
