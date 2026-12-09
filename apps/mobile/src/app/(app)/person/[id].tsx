import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Achievements, PersonCard, PersonHealth } from '@abutair/shared';
import { ageOn, canReadHealth, isOrphan } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Avatar, Card, ErrorState, Notice, SkeletonList, Group, GroupRow, GroupTitle } from '@/components/ui';
import { ActionSheet, type SheetAction } from '@/components/chat/action-sheet';
import { pickImage, uploadImage } from '@/lib/media';
import { Icon, type IconName } from '@/components/icon';
import { PersonBadges } from '@/screens/household-view';
import { toast } from '@/components/toast';
import { ImageViewer } from '@/components/image-viewer';
import { api, errorMessage } from '@/lib/api';
import { countAr, formatDate, todayIso, YEARS } from '@/lib/format';
import { OrphanFileCard } from '@/screens/orphan-file-card';
import { EDUCATION, RELATION } from '@/lib/labels';
import { useMe, toActor } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { font, space } from '@/theme';

type Full = PersonCard & { detailLevel: 'full'; branchName: string | null; branchId: string | null; householdId: string | null; fatherId: string | null; fatherName: string | null; motherId: string | null; motherName: string | null; hasNationalId: boolean; occupation?: string | null; photoId?: string | null; notes?: string | null; marriages: { id: string; status: string; spouseName: string; spouseId: string; startDate: string | null }[]; achievements?: Achievements };
type Names = { detailLevel: 'names'; id: string; fullName: string; branchName: string | null; householdId: string | null; photoId?: string | null };
const MSTATUS: Record<string, string> = { active: 'قائم', divorced: 'منفصل (طلاق)', widowed: 'انتهى بالوفاة' };

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe(); const { c } = useTheme();
  const q = useQuery({ queryKey: ['person', id], queryFn: () => api<Full | Names>(`/persons/${id}`) });
  const [menu, setMenu] = useState(false);
  const p = q.data;
  const canEdit = !!p && p.detailLevel === 'full' && (me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === p.branchId));
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: p?.fullName ?? 'فرد', headerRight: canEdit ? () => (
        <Pressable accessibilityRole="button" accessibilityLabel="خيارات الفرد" onPress={() => setMenu(true)} hitSlop={8} style={{ padding: 8 }} testID="person-menu">
          <Icon name="settings" color={c.primary} />
        </Pressable>
      ) : undefined }} />
      {q.isLoading ? <SkeletonList count={2} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : p!.detailLevel === 'names' ? (
        <>
          <PersonHead personId={p!.id} name={p!.fullName} photoId={p!.photoId ?? null} sub={p!.branchName ?? undefined} />
          <Notice text="تظهر لك الأسماء فقط." />
          <Group>
            <GroupRow icon="tree" tone="primary" title="عرض في شجرة العائلة" onPress={() => router.push(`/tree/${p!.id}`)} />
            {p!.householdId ? <GroupRow icon="household" title="عرض الأسرة" onPress={() => router.push(`/household/${p!.householdId}`)} /> : null}
          </Group>
        </>
      ) : <FullPerson f={p as Full} canEdit={canEdit} menu={menu} closeMenu={() => setMenu(false)} />}
    </Screen>
  );
}

const parentWord = (f: Full, role: 'father' | 'mother') => (role === 'father' ? (f.gender === 'f' ? 'أبيها' : 'أبيه') : (f.gender === 'f' ? 'أمها' : 'أمه'));

/** D80: one person. Head (picture, name, relation, branch, badges), up to three facts, close family, achievements, then the
 *  protected data (ID, health, orphan file) behind a tap. Admin tools are in the settings menu at the top. */
function FullPerson({ f, canEdit, menu, closeMenu }: { f: Full; canEdit: boolean; menu: boolean; closeMenu: () => void }) {
  const { me } = useMe(); const { c } = useTheme(); const qc = useQueryClient();
  const [nid, setNid] = useState<string>(); const [nidBusy, setNidBusy] = useState(false);
  const revealId = async () => {
    setNidBusy(true);
    try { setNid((await api<{ nationalId: string }>(`/persons/${f.id}/national-id`)).nationalId); setTimeout(() => setNid(undefined), 30_000); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setNidBusy(false); }
  };
  const alive = f.vitalStatus === 'alive';
  const age = alive && f.birthDate ? ageOn(f.birthDate, todayIso()) : null;
  const facts: { label: string; value: string }[] = [
    age !== null ? { label: 'العمر', value: age < 1 ? 'أقل من سنة' : countAr(age, YEARS) } : null,
    { label: 'الميلاد', value: f.birthDate ? formatDate(f.birthDate) : 'غير مسجل' },
    !alive ? { label: f.vitalStatus === 'martyr' ? 'الاستشهاد' : 'الوفاة', value: f.deathDate ? formatDate(f.deathDate) : 'غير مسجل' } : null,
    f.occupation ? { label: 'المهنة', value: f.occupation } : null,
  ].filter((x) => x !== null).slice(0, 3);
  const showHealth = !!me && alive && (canReadHealth(toActor(me), f.branchId) || (me.householdId === f.householdId && (me.role === 'head' || me.role === 'member')));
  const orphanCommittee = me?.role === 'high_committee' || me?.role === 'orphans_committee';
  const memorialManaged = canEdit && !!me?.photos && f.gender === 'm' && !alive;
  const ach = f.achievements;
  const achRows: { icon: IconName; text: string }[] = ach ? [
    ach.quranHafiz ? { icon: 'quran' as const, text: 'حافظ للقرآن الكريم' } : null,
    ach.educationLevel ? { icon: 'graduation' as const, text: `${EDUCATION[ach.educationLevel]}${ach.major ? ` · ${ach.major}` : ''}` } : null,
    ach.tawjihiYear ? { icon: 'pride' as const, text: `التوجيهي ${ach.tawjihiYear}${ach.tawjihiAvg != null ? ` · المعدل ${ach.tawjihiAvg}` : ''}` } : null,
  ].filter((x) => x !== null) : [];

  // ---- admin tools (menu) ----
  const linkParent = (role: 'father' | 'mother') => router.push({ pathname: '/admin/parent-link', params: { id: f.id, role, name: f.fullName, gender: f.gender, fam: f.isFamilyMember ? '1' : '0' } });
  const unlinkParent = (role: 'father' | 'mother') => Alert.alert('إلغاء الربط', `سيُفصل ${f.fullName} عن ${parentWord(f, role)} ${(role === 'father' ? f.fatherName : f.motherName) ?? ''}. لا يُحذف أحد من السجل.`, [
    { text: 'تراجع', style: 'cancel' },
    { text: 'إلغاء الربط', style: 'destructive', onPress: async () => {
      try { await api(`/admin/persons/${f.id}/parents`, { method: 'PUT', body: { role, parentId: null } }); await qc.invalidateQueries(); toast('أُلغي الربط'); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    } },
  ]);
  const setMarriage = (m: Full['marriages'][number]) => {
    const set = (status: string) => api(`/admin/marriages/${m.id}`, { method: 'PATCH', body: { status, endDate: status === 'active' ? null : todayIso() } })
      .then(() => { qc.invalidateQueries({ queryKey: ['person'] }); qc.invalidateQueries({ queryKey: ['tree'] }); toast('حُفظت حالة الزواج'); }, (e) => toast(errorMessage(e), { tone: 'error' }));
    Alert.alert(`حالة الزواج من ${m.spouseName}`, 'يُسجَّل التغيير باسمك في سجل التدقيق.',
      [{ text: 'إلغاء', style: 'cancel' as const }, ...(['active', 'divorced', 'widowed'] as const).filter((s) => s !== m.status).map((s) => ({ text: MSTATUS[s], onPress: () => set(s) }))]);
  };
  const memorialDone = () => Promise.all([qc.invalidateQueries({ queryKey: ['person', f.id] }), qc.invalidateQueries({ queryKey: ['memorial'] })]);
  const memorialPick = () => Alert.alert('صورة الذكرى', 'أضف الصورة بموافقة الأهل. تظهر لأفراد العائلة المسجلين فقط.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'اختيار صورة', onPress: async () => {
      const uri = await pickImage('memorial'); if (!uri) return;
      try { await uploadImage(`/admin/persons/${f.id}/photo`, uri); await memorialDone(); toast('حُفظت صورة الذكرى', { tone: 'ok' }); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); }
    } },
  ]);
  const memorialRemove = async () => {
    try { await api(`/admin/persons/${f.id}/photo`, { method: 'DELETE' }); await memorialDone(); toast('أُزيلت الصورة'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  const actions: SheetAction[] = canEdit ? [
    { icon: 'edit', label: 'تعديل البيانات', onPress: () => router.push({ pathname: '/admin/person-edit', params: { id: f.id } }) },
    { icon: f.fatherId ? 'edit' : 'tree', label: f.fatherId ? 'تغيير الأب' : 'ربط الأب', onPress: () => linkParent('father') },
    { icon: f.motherId ? 'edit' : 'tree', label: f.motherId ? 'تغيير الأم' : 'ربط الأم', onPress: () => linkParent('mother') },
    ...(f.fatherId ? [{ icon: 'delete' as const, label: 'إلغاء ربط الأب', danger: true, onPress: () => unlinkParent('father') }] : []),
    ...(f.motherId ? [{ icon: 'delete' as const, label: 'إلغاء ربط الأم', danger: true, onPress: () => unlinkParent('mother') }] : []),
    ...f.marriages.map((m) => ({ icon: 'wedding' as const, label: `حالة الزواج من ${m.spouseName}`, onPress: () => setMarriage(m) })),
    ...(f.gender === 'f' && alive && !f.marriages.some((m) => m.status === 'active') ? [{ icon: 'widow' as const, label: 'زوجها المتوفى غير مسجل؟ أضفه', onPress: () => router.push({ pathname: '/admin/late-husband', params: { id: f.id, name: f.fullName, fam: f.isFamilyMember ? '1' : '0' } }) }] : []),
    ...(alive && f.householdId && f.relation && f.relation !== 'head' ? [{ icon: 'household' as const, label: 'تزوج أو انفصل؟ اجعله أسرة مستقلة', onPress: () => router.push({ pathname: '/admin/own-household', params: { id: f.id, name: f.fullName } }) }] : []),
    ...(showHealth ? [{ icon: 'health' as const, label: 'تعديل الحالة الصحية', onPress: () => router.push({ pathname: '/admin/health', params: { id: f.id, gender: f.gender } }) }] : []),
    ...(memorialManaged ? [{ icon: 'image' as const, label: f.photoId ? 'تغيير صورة الذكرى' : 'إضافة صورة الذكرى', onPress: memorialPick }] : []),
    ...(memorialManaged && f.photoId ? [{ icon: 'delete' as const, label: 'إزالة صورة الذكرى', danger: true, onPress: memorialRemove }] : []),
    { icon: 'close', label: 'إلغاء', onPress: () => {} },
  ] : [];

  const relationLine = [f.relation ? RELATION[f.relation] : null, f.branchName].filter(Boolean).join(' · ');
  return (
    <>
      {canEdit ? <ActionSheet visible={menu} title={f.fullName} actions={actions} onClose={closeMenu} /> : null}
      <PersonHead personId={f.id} name={f.fullName} photoId={f.photoId ?? null} managed={memorialManaged} sub={relationLine || undefined} badges={<PersonBadges p={f} />} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {facts.map((x) => (
          <Card key={x.label} style={styles.fact}>
            <Text variant="caption" color="muted">{x.label}</Text>
            <Text variant="label" style={{ textAlign: 'center' }} numberOfLines={2}>{x.value}</Text>
          </Card>
        ))}
      </View>
      <GroupTitle>العائلة القريبة</GroupTitle>
      <Group>
        <GroupRow title={f.fatherName ?? 'الأب غير مسجل'} subtitle="الأب" leading={f.fatherName ? <Avatar name={f.fatherName} size={36} /> : <Icon name="provider" size={22} color={c.muted} />} onPress={f.fatherId ? () => router.push(`/person/${f.fatherId}`) : undefined} />
        <GroupRow title={f.motherName ?? 'الأم غير مسجلة'} subtitle="الأم" leading={f.motherName ? <Avatar name={f.motherName} size={36} /> : <Icon name="widow" size={22} color={c.muted} />} onPress={f.motherId ? () => router.push(`/person/${f.motherId}`) : undefined} />
        {f.marriages.map((m) => <GroupRow key={m.id} title={m.spouseName} subtitle={`${f.gender === 'm' ? 'الزوجة' : 'الزوج'} · ${MSTATUS[m.status] ?? m.status}`} leading={<Avatar name={m.spouseName} size={36} />} onPress={() => router.push(`/person/${m.spouseId}`)} />)}
        <GroupRow icon="tree" tone="primary" title="عرض في شجرة العائلة" subtitle="الآباء والأبناء والإخوة" onPress={() => router.push(`/tree/${f.id}`)} />
      </Group>
      {achRows.length ? <><GroupTitle>الإنجازات</GroupTitle><Group>{achRows.map((r) => <GroupRow key={r.text} icon={r.icon} title={r.text} leading={<Icon name={r.icon} size={22} color={c.primary} />} />)}</Group></> : null}
      {canEdit && f.notes ? (
        <Card style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="edit" color={c.muted} size={20} /><Text variant="label">ملاحظات</Text></View>
          <Text color="muted" selectable>{f.notes}</Text>
          <Text variant="caption" color="muted">يراها المندوب واللجنة فقط</Text>
        </Card>
      ) : null}
      {f.hasNationalId || showHealth || (isOrphan(f.orphanKind) && (orphanCommittee || me?.role === 'branch_rep')) ? (
        <>
          <GroupTitle>بيانات محمية</GroupTitle>
          <Group>
            {f.hasNationalId ? (
              <GroupRow icon="idcard" title="رقم الهوية" chevron={false} onPress={nid ? undefined : revealId}
                subtitle={nid ? <Text variant="title" style={{ writingDirection: 'ltr', letterSpacing: 2 }} selectable>{nid}</Text> : 'للمشرفين فقط · يظهر 30 ثانية ويُسجَّل كل عرض باسمك'}
                right={nidBusy ? <ActivityIndicator color={c.primary} /> : nid ? null : <Icon name="lock" size={18} color={c.muted} />} label={nid ? undefined : 'إظهار رقم الهوية'} />
            ) : null}
            {showHealth ? <HealthRow id={f.id} /> : null}
            {isOrphan(f.orphanKind) && (orphanCommittee || me?.role === 'branch_rep') ? <GroupRow icon="orphan" title="ملف اليتيم والكفالات" onPress={() => router.push(`/admin/orphan/${f.id}`)} /> : null}
          </Group>
        </>
      ) : null}
      {/* D49: in the year after turning 18 the orphan page is gone but the file is kept; committees reach it here. */}
      {!isOrphan(f.orphanKind) && orphanCommittee && alive && age === 18 ? <OrphanFileCard id={f.id} /> : null}
    </>
  );
}

/** D30: health is fetched only on tap, because every admin read is audited. */
function HealthRow({ id }: { id: string }) {
  const { c } = useTheme(); const [h, setH] = useState<PersonHealth>(); const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); try { setH(await api<PersonHealth>(`/persons/${id}/health`)); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); } };
  const items = h ? [h.chronicIllness && `مرض مزمن: ${h.chronicIllness}`, h.disability && `إعاقة: ${h.disability}`, h.warInjury && `إصابة حرب: ${h.warInjury}`, h.pregnantNow && (h.pregnancyMonth ? `حامل في الشهر ${h.pregnancyMonth}${h.pregnancyOverdue ? '، تجاوزت موعد الولادة' : ''}` : 'حامل'), h.nursing && 'مرضعة'].filter(Boolean) as string[] : [];
  const sub: ReactNode = !h ? 'بيانات حساسة · يُسجَّل اطلاع المشرفين عليها' : (
    <View style={{ gap: 2 }}>
      {h.needsReview ? <Text variant="caption" style={{ color: c.warning }}>منقولة من النظام القديم وتحتاج تأكيدًا.</Text> : null}
      {items.length ? items.map((t) => <Text key={t}>{t}</Text>) : <Text color="muted">لا حالات مسجلة.</Text>}
    </View>
  );
  return <GroupRow icon="health" title="الحالة الصحية" subtitle={sub} chevron={false} onPress={h ? undefined : load} label={h ? undefined : 'عرض الحالة الصحية'}
    right={busy ? <ActivityIndicator color={c.primary} /> : h ? null : <Icon name="lock" size={18} color={c.muted} />} />;
}

/** The person's head: picture (tap to open it full screen), name, one line, badges. Members report a photo, the high committee removes it (D46).
 *  managed: a memorial photo this user manages from the menu, so no report or remove here. */
function PersonHead({ personId, name, photoId, managed, sub, badges }: { personId: string; name: string; photoId: string | null; managed?: boolean; sub?: string; badges?: ReactNode }) {
  const { me } = useMe(); const qc = useQueryClient(); const [open, setOpen] = useState(false);
  const report = (reason: string) => api('/reports', { body: { mediaId: photoId, reason } }).then(() => toast('وصل البلاغ، شكرًا لك', { tone: 'ok' }), (e) => toast(errorMessage(e), { tone: 'error' }));
  const remove = () => Alert.alert('إزالة الصورة؟', 'تُحذف الصورة نهائيًا ويُسجَّل ذلك باسمك.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'إزالة', style: 'destructive', onPress: () => api(`/admin/media/${photoId}`, { method: 'DELETE' }).then(() => { qc.invalidateQueries({ queryKey: ['person', personId] }); toast('أُزيلت الصورة'); }, (e) => toast(errorMessage(e), { tone: 'error' })) },
  ]);
  const own = me?.personId === personId;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Pressable disabled={!photoId} onPress={() => setOpen(true)} accessibilityRole={photoId ? 'imagebutton' : undefined} accessibilityLabel={photoId ? `صورة ${name}، اضغط للتكبير` : undefined}>
          <Avatar name={name} size={72} photoId={photoId} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" accessibilityRole="header" style={{ fontFamily: font.bold }}>{name}</Text>
          {sub ? <Text variant="caption" color="muted">{sub}</Text> : null}
          {badges}
        </View>
      </View>
      {photoId && me && !own && !managed ? (
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          <Button variant="text" compact icon="report" label="الإبلاغ عن الصورة" onPress={() => Alert.alert('الإبلاغ عن الصورة', 'يصل البلاغ إلى اللجنة العليا للمراجعة.', [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'صورة امرأة أو طفل', onPress: () => report('صورة امرأة أو طفل') },
            { text: 'صورة غير مناسبة', onPress: () => report('صورة غير مناسبة') },
          ])} />
          {me.role === 'high_committee' ? <Button variant="text" compact icon="delete" label="إزالة" onPress={remove} /> : null}
        </View>
      ) : null}
      {photoId ? <ImageViewer id={open ? photoId : null} label={`صورة ${name}`} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fact: { flex: 1, alignItems: 'center', paddingVertical: space.sm, paddingHorizontal: space.xs, gap: 2 },
});
