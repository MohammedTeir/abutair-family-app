import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nameKey, type Branch, type HouseholdRow } from '@abutair/shared';
import { Badge, Chip, ChipRow, EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { OfflineBanner } from '@/components/screen';
import { ActionSheet, type SheetAction } from '@/components/chat/action-sheet';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

export default function BranchScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>(); const { c } = useTheme(); const { me } = useMe();
  const insets = useSafeAreaInsets(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['branch-households', id], queryFn: () => api<HouseholdRow[]>(`/branches/${id}/households`) });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const branch = branches.data?.find((b) => b.id === id);
  const title = branch?.name ?? name ?? 'الفرع';
  const hc = me?.role === 'high_committee';
  const canEdit = hc || (me?.role === 'branch_rep' && me.branchId === id);
  // D77: the high committee selects households and moves them together.
  const [selecting, setSelecting] = useState(false); const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(''); const [sort, setSort] = useState<'name' | 'members' | 'orphans'>('name'); const [filter, setFilter] = useState<'all' | 'orphans' | 'review'>('all');
  const [menu, setMenu] = useState(false);
  // The server sends orphan counts and the missing-data flag only to those who see household details.
  const showDetails = (q.data ?? []).some((h) => h.orphans !== null);
  const rows = (q.data ?? []).filter((h) => {
    // D69/D78: the same folding as the server's name search, so ابوطير finds أبو طير.
    const matchesSearch = !search.trim() || nameKey(h.headName).includes(nameKey(search));
    const matchesFilter = filter === 'all' || (filter === 'orphans' ? (h.orphans ?? 0) > 0 : !!h.needsReview);
    return matchesSearch && matchesFilter;
  }).sort((a, b) => sort === 'members' ? b.members - a.members : sort === 'orphans' ? (b.orphans ?? 0) - (a.orphans ?? 0) : a.headName.localeCompare(b.headName, 'ar'));
  const narrowed = !!search.trim() || filter !== 'all';
  const allPicked = rows.length > 0 && rows.every((h) => picked.has(h.id));
  const toggle = (hid: string) => setPicked((s) => { const n = new Set(s); if (n.has(hid)) n.delete(hid); else n.add(hid); return n; });
  const stop = () => { setSelecting(false); setPicked(new Set()); };
  const move = () => {
    // All picked households, also those a later search or filter hides.
    const ids = (q.data ?? []).filter((h) => picked.has(h.id)).map((h) => h.id);
    if (!ids.length) { toast('اختر أسرة واحدة على الأقل'); return; }
    stop();
    router.push({ pathname: '/admin/household-move', params: { ids: ids.join(','), from: id } });
  };
  const archive = () => Alert.alert(`أرشفة ${title}؟`, 'يختفي الفرع من القوائم والاختيارات والإحصاءات، وتبقى السجلات القديمة باسمه. يمكنك إعادته لاحقًا من الفروع المؤرشفة.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'أرشفة', style: 'destructive', onPress: async () => {
      try { await api(`/admin/branches/${id}/archive`, { method: 'POST' }); await qc.invalidateQueries(); toast('أُرشف الفرع'); router.back(); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    } },
  ]);
  const actions: SheetAction[] = [
    { icon: 'check', label: 'تحديد أسر لنقلها', onPress: () => setSelecting(true) },
    ...(branch && !branch.isHolding ? [
      { icon: 'edit' as const, label: 'تغيير اسم الفرع', onPress: () => router.push({ pathname: '/admin/branch-new', params: { id, name: title } }) },
      { icon: 'inbox' as const, label: 'أرشفة الفرع', danger: true, onPress: archive },
    ] : []),
    { icon: 'close', label: 'إلغاء', onPress: () => {} },
  ];
  const header = () => {
    if (selecting) return <Button compact variant="text" label="إنهاء التحديد" onPress={stop} testID="branch-select-done" />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {canEdit ? <Button compact variant="text" icon="add" label="أسرة" onPress={() => router.push({ pathname: '/admin/household-new', params: { branchId: id } })} /> : null}
        {hc ? <Pressable accessibilityRole="button" accessibilityLabel="خيارات الفرع" onPress={() => setMenu(true)} hitSlop={8} style={styles.headerBtn} testID="branch-menu">
          <Icon name="settings" color={c.primary} />
        </Pressable> : null}
      </View>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: selecting ? `${picked.size} محددة` : title, headerRight: canEdit ? header : undefined }} />
      <OfflineBanner />
      <ActionSheet visible={menu} title={title} actions={actions} onClose={() => setMenu(false)} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <Field label="بحث في أسر الفرع" value={search} onChangeText={setSearch} placeholder="ابحث باسم رب الأسرة" returnKeyType="search" />
      </View>
      {/* Filters and sorting in separate rows: in one row a sort chip read like a second filter. Counts of orphans and missing data
          reach only those who see the household details. */}
      {showDetails ? <ChipRow>
        <Chip label={`كل الأسر (${q.data?.length ?? 0})`} selected={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label="فيها أيتام" selected={filter === 'orphans'} onPress={() => setFilter('orphans')} />
        <Chip label="ناقصة البيانات" selected={filter === 'review'} onPress={() => setFilter('review')} />
      </ChipRow> : null}
      <View style={styles.sortRow}>
        <Text variant="caption" color="muted">الترتيب:</Text>
        <View style={{ flex: 1 }}><ChipRow>
          <Chip label="الاسم" selected={sort === 'name'} onPress={() => setSort('name')} />
          <Chip label="عدد الأفراد" selected={sort === 'members'} onPress={() => setSort('members')} />
          {showDetails ? <Chip label="عدد الأيتام" selected={sort === 'orphans'} onPress={() => setSort('orphans')} /> : null}
        </ChipRow></View>
      </View>
      {selecting ? (
        <View style={[styles.selectBar, { backgroundColor: c.surface, borderBottomColor: c.hairline }]}>
          <Text variant="caption" color="muted" style={{ flex: 1 }}>اضغط على الأسر لتحديدها</Text>
          <Button compact variant="text" label={allPicked ? 'إلغاء تحديد الظاهر' : narrowed ? `تحديد الظاهر (${rows.length})` : 'تحديد الكل'} onPress={() => setPicked((p) => { const n = new Set(p); for (const h of rows) { if (allPicked) n.delete(h.id); else n.add(h.id); } return n; })} testID="branch-select-all" />
        </View>
      ) : null}
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <FlashList data={rows} keyExtractor={(h) => h.id} extraData={selecting ? picked : null} onRefresh={() => q.refetch()} refreshing={q.isRefetching}
          ListEmptyComponent={<EmptyState icon="household" title="لا أسر في هذا الفرع بعد" body={hc && branch && !branch.isHolding ? 'إن لم يعد لهذا الفرع حاجة فأرشفه من زر الخيارات في الأعلى.' : undefined} />}
          renderItem={({ item }) => {
            const on = picked.has(item.id);
            const badges = item.orphans ? <Badge kind="orphan" text={`${item.orphans} أيتام`} /> : undefined;
            if (!selecting) return <ListRow icon="household" title={item.headName} subtitle={`${item.members} فرد`} badges={badges} onPress={() => router.push(`/household/${item.id}`)} />;
            return (
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${item.headName}، ${item.members} فرد`} onPress={() => toggle(item.id)}
                style={[styles.pickRow, { borderColor: c.hairline, backgroundColor: on ? c.primaryContainer : 'transparent' }]}>
                <View style={[styles.box, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primary : 'transparent' }]}>
                  {on ? <Icon name="check" size={18} color={c.onPrimary} /> : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="heading" numberOfLines={2}>{item.headName}</Text>
                  <Text variant="caption" color="muted">{`${item.members} فرد`}</Text>
                  {badges ? <View style={{ flexDirection: 'row' }}>{badges}</View> : null}
                </View>
              </Pressable>
            );
          }} />
      )}
      {selecting ? (
        <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.hairline, paddingBottom: insets.bottom + space.md }]}>
          <Button icon="branch" label={picked.size ? `نقل ${picked.size} إلى فرع آخر` : 'اختر الأسر أولًا'} disabled={!picked.size} onPress={move} testID="branch-move-selected" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtn: { padding: space.sm, marginHorizontal: space.xs },
  selectBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 64 },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  sortRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.xs },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
