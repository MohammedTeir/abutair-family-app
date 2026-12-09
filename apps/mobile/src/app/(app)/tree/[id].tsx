import { Pressable, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { FamilyTree, TreeNode } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Avatar, ErrorState, Group, GroupRow, GroupTitle, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/hooks/use-theme';
import { font, space } from '@/theme';

const MSTATUS: Record<string, string> = { active: 'زواج قائم', divorced: 'منفصلان', widowed: 'انتهى بالوفاة' };
/** The ancestor's place, counted up from the person: father, grandfather, great-grandfather, then "من الأجداد". */
const GEN = ['الأب', 'الجد', 'والد الجد', 'جد الجد'];
const FAMILY = 'أبو طير';
const vitalWord = (n: TreeNode) => (n.vitalStatus === 'martyr' ? (n.gender === 'f' ? 'شهيدة' : 'شهيد') : n.vitalStatus === 'deceased' ? (n.gender === 'f' ? 'رحمها الله' : 'رحمه الله') : null);
const firstName = (n: TreeNode) => n.fullName.trim().split(/\s+/)[0];
const sub = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(' · ');

/** D21 + D81: the family tree around one person. On top, the nasab as Arabic says it ("سالم بن محمود بن إبراهيم… أبو طير"),
 *  every name in it opens that person's tree; then the father line from the oldest, then spouses, children and siblings as rows.
 *  Names and vital status only. */
export default function TreeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['tree', id], queryFn: () => api<FamilyTree>(`/tree/${id}`) });
  const t = q.data;
  const go = (n: TreeNode) => router.push(`/tree/${n.id}`);
  const row = (n: TreeNode, subtitle: string) => (
    <GroupRow key={n.id} title={n.fullName} subtitle={subtitle || undefined} leading={<Avatar name={n.fullName} size={36} photoId={n.photoId} />} onPress={() => go(n)} label={[n.fullName, subtitle].filter(Boolean).join('، ')} />
  );
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: 'شجرة العائلة' }} />
      {q.isLoading ? <SkeletonList count={3} /> : q.isError || !t ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <View style={[styles.head, { backgroundColor: c.primaryContainer }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Avatar name={t.person.fullName} size={56} photoId={t.person.photoId} strong />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="title" accessibilityRole="header" style={{ color: c.onPrimaryContainer, fontFamily: font.bold }}>{t.person.fullName}</Text>
                <Text variant="caption" style={{ color: c.onPrimaryContainer }}>
                  {sub(vitalWord(t.person), !t.person.isFamilyMember && 'من خارج العائلة') || null}
                  {t.mother ? <>{vitalWord(t.person) || !t.person.isFamilyMember ? ' · ' : ''}{t.person.gender === 'f' ? 'أمها ' : 'أمه '}<Text variant="caption" style={{ color: c.onPrimaryContainer, fontFamily: font.bold, textDecorationLine: 'underline' }} onPress={() => go(t.mother!)} accessibilityRole="link">{t.mother.fullName}</Text></> : null}
                </Text>
              </View>
            </View>
            {t.ancestors.length ? (
              <View accessible accessibilityRole="text" accessibilityLabel={`النسب: ${[firstName(t.person), ...t.ancestors.map(firstName)].join(' بن ')}`} style={{ gap: 2 }}>
                <Text style={[styles.nasab, { color: c.onPrimaryContainer }]}>
                  <Text style={{ fontFamily: font.bold }}>{firstName(t.person)}</Text>
                  {t.ancestors.map((a, i) => (
                    <Text key={a.id}>
                      <Text style={{ opacity: 0.65 }}>{i === 0 && t.person.gender === 'f' ? ' بنت ' : ' بن '}</Text>
                      <Text onPress={() => go(a)} accessibilityRole="link" style={{ fontFamily: font.medium, textDecorationLine: 'underline' }}>{firstName(a)}</Text>
                    </Text>
                  ))}
                  {t.person.fullName.includes(FAMILY) ? <Text style={{ fontFamily: font.bold }}>{` ${FAMILY}`}</Text> : null}
                </Text>
                <Text variant="caption" style={{ color: c.onPrimaryContainer, opacity: 0.8 }}>اضغط أي اسم في النسب لعرض شجرته</Text>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`ملف ${t.person.fullName}`} onPress={() => router.push(`/person/${t.person.id}`)} hitSlop={8} style={styles.profile}>
              <Icon name="person" size={18} color={c.onPrimaryContainer} />
              <Text variant="label" style={{ color: c.onPrimaryContainer }}>عرض الملف</Text>
            </Pressable>
          </View>

          {t.ancestors.length ? (
            <>
              <GroupTitle>سلسلة النسب</GroupTitle>
              <Group>{[...t.ancestors].reverse().map((a, i, all) => row(a, sub(GEN[all.length - 1 - i] ?? 'من الأجداد', vitalWord(a))))}</Group>
            </>
          ) : <Notice icon="tree" text="الأب غير مسجل في السجل بعد، فلا تظهر سلسلة النسب." />}

          {t.spouses.length ? (
            <>
              <GroupTitle>{t.person.gender === 'm' ? (t.spouses.length > 1 ? 'الزوجات' : 'الزوجة') : 'الزوج'}</GroupTitle>
              <Group>{t.spouses.map((s) => row(s, sub(MSTATUS[s.marriageStatus], vitalWord(s), !s.isFamilyMember && 'من خارج العائلة')))}</Group>
            </>
          ) : null}

          <GroupTitle>{`الأبناء (${t.children.length})`}</GroupTitle>
          {t.children.length ? <Group>{t.children.map((k) => row(k, sub(k.gender === 'f' ? 'ابنة' : 'ابن', vitalWord(k))))}</Group>
            : <Text color="muted">لا أبناء مسجلون.</Text>}

          {t.siblings.length ? (
            <>
              <GroupTitle>{`الإخوة والأخوات (${t.siblings.length})`}</GroupTitle>
              <Group>{t.siblings.map((s) => row(s, sub(s.gender === 'f' ? 'أخت' : 'أخ', vitalWord(s))))}</Group>
            </>
          ) : null}
          <Text variant="caption" color="muted">تعرض الشجرة الأسماء فقط. اضغط على أي اسم لعرض شجرته.</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { borderRadius: 18, padding: space.lg, gap: space.md },
  nasab: { fontSize: 18, lineHeight: 34, fontFamily: 'IBMPlexSansArabic_400Regular' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 },
});
