import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { FamilyTree, TreeNode } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Avatar, ErrorState, Notice, SectionTitle, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/hooks/use-theme';
import { MIN_TOUCH, radius, space } from '@/theme';

const MSTATUS: Record<string, string> = { active: 'زواج قائم', divorced: 'منفصلان', widowed: 'انتهى بالوفاة' };
/** The ancestor's place, counted up from the person: father, grandfather, great-grandfather, then "من الأجداد". */
const GEN = ['الأب', 'الجد', 'والد الجد', 'جد الجد'];
const vitalWord = (n: TreeNode) => (n.vitalStatus === 'martyr' ? (n.gender === 'f' ? 'شهيدة' : 'شهيد') : n.vitalStatus === 'deceased' ? (n.gender === 'f' ? 'رحمها الله' : 'رحمه الله') : null);

/** D21: an interactive family tree. Tap any name to re-centre on that person. Names and vital status only. */
export default function TreeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['tree', id], queryFn: () => api<FamilyTree>(`/tree/${id}`) });
  const t = q.data;
  const go = (n: TreeNode) => router.push(`/tree/${n.id}`);
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: 'شجرة العائلة' }} />
      {q.isLoading ? <SkeletonList count={3} /> : q.isError || !t ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          {t.ancestors.length ? (
            <View accessibilityRole="list" accessibilityLabel="سلسلة النسب من الأقدم">
              <SectionTitle>سلسلة النسب</SectionTitle>
              {[...t.ancestors].reverse().map((a, i, all) => (
                <View key={a.id} style={styles.chainItem}>
                  <Text variant="caption" color="muted">{GEN[all.length - 1 - i] ?? 'من الأجداد'}</Text>
                  <Node n={a} onPress={() => go(a)} compact />
                  <Line />
                </View>
              ))}
            </View>
          ) : <Notice icon="tree" text="الأب غير مسجل في السجل بعد، فلا تظهر سلسلة النسب." />}

          <Node n={t.person} focus />
          {t.mother ? <Text variant="caption" color="muted" align="center">الأم: <Text variant="caption" color="primary" onPress={() => go(t.mother!)} accessibilityRole="link">{t.mother.fullName}</Text></Text> : null}

          {t.spouses.length ? (
            <>
              <SectionTitle>{t.person.gender === 'm' ? 'الزوجات' : 'الزوج'}</SectionTitle>
              <Grid>{t.spouses.map((s) => <Node key={s.id} n={s} note={MSTATUS[s.marriageStatus]} onPress={() => go(s)} />)}</Grid>
            </>
          ) : null}

          {t.children.length ? <Fork /> : null}
          <SectionTitle>{`الأبناء (${t.children.length})`}</SectionTitle>
          {t.children.length ? <Grid>{t.children.map((c) => <Node key={c.id} n={c} onPress={() => go(c)} />)}</Grid>
            : <Text color="muted">لا أبناء مسجلون.</Text>}

          {t.siblings.length ? (
            <>
              <SectionTitle>{`الإخوة والأخوات (${t.siblings.length})`}</SectionTitle>
              <Grid>{t.siblings.map((s) => <Node key={s.id} n={s} onPress={() => go(s)} />)}</Grid>
            </>
          ) : null}
          <Text variant="caption" color="muted">تعرض الشجرة الأسماء فقط. اضغط على أي اسم لعرض شجرته.</Text>
        </>
      )}
    </Screen>
  );
}

/** The link between generations in the chain: a short line ending in a dot. */
function Line() {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={[styles.line, { backgroundColor: c.primary }]} />
      <View style={[styles.dot, { backgroundColor: c.primary }]} />
    </View>
  );
}
/** From the person down to the children: a stem and a bar across. */
function Fork() {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={[styles.line, { backgroundColor: c.primary }]} />
      <View style={[styles.bar, { backgroundColor: c.primary }]} />
    </View>
  );
}
function Grid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

function Node({ n, onPress, focus, compact, note }: { n: TreeNode; onPress?: () => void; focus?: boolean; compact?: boolean; note?: string }) {
  const { c } = useTheme();
  const vital = vitalWord(n);
  const parts = n.fullName.trim().split(/\s+/);
  const first = parts[0]; const rest = parts.slice(1).join(' ');
  const label = [n.fullName, vital, !n.isFamilyMember ? 'من خارج العائلة' : null, note].filter(Boolean).join('، ');
  const body = (
    <>
      {focus ? <View style={{ borderRadius: 40, padding: 3, backgroundColor: c.surface }}><Avatar name={n.fullName} size={64} photoId={n.photoId} /></View>
        : <Avatar name={n.fullName} size={compact ? 32 : 40} photoId={n.photoId} />}
      <Text variant={focus ? 'title' : 'heading'} align="center" style={focus ? { color: c.onPrimaryContainer } : undefined}>{first}</Text>
      {rest && !compact ? <Text variant="caption" align="center" color={focus ? undefined : 'muted'} numberOfLines={2} style={focus ? { color: c.onPrimaryContainer } : undefined}>{rest}</Text> : null}
      {vital ? (
        <View style={styles.vital}>
          <Icon name={n.vitalStatus === 'martyr' ? 'martyr' : 'deceased'} size={14} color={focus ? c.onPrimaryContainer : c.muted} />
          <Text variant="caption" style={{ color: focus ? c.onPrimaryContainer : c.muted }}>{vital}</Text>
        </View>
      ) : null}
      {note ? <Text variant="caption" color="muted" align="center">{note}</Text> : null}
      {!n.isFamilyMember ? <Text variant="caption" color="muted" align="center">من خارج العائلة</Text> : null}
    </>
  );
  const style = [styles.node, compact && styles.compact, { backgroundColor: focus ? c.primaryContainer : c.surface, borderColor: focus ? c.primary : c.hairline }];
  if (!onPress) return <View style={[style, styles.focus]} accessible accessibilityLabel={label}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="عرض شجرته" onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}>{body}</Pressable>;
}

const styles = StyleSheet.create({
  chainItem: { alignItems: 'center' },
  line: { width: 2, height: space.md, opacity: 0.6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginBottom: space.xs, opacity: 0.6 },
  bar: { height: 2, width: '70%', borderRadius: 1, opacity: 0.6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  node: { minHeight: MIN_TOUCH, minWidth: 104, flexGrow: 1, flexBasis: '30%', borderWidth: 1.5, borderRadius: radius.card, paddingVertical: space.sm, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center', gap: 2 },
  // In the vertical chain flexBasis would act as a height and clip the photo: size to content there.
  compact: { flexGrow: 0, flexBasis: 'auto', alignSelf: 'center', minWidth: 180, flexDirection: 'row', gap: space.sm },
  focus: { alignSelf: 'stretch', paddingVertical: space.md },
  vital: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
