import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Achievements, PersonCard, PersonHealth } from '@abutair/shared';
import { ageOn, canReadHealth, isOrphan } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Avatar, Card, ErrorState, Notice, SkeletonList, SectionTitle, ListRow, InfoRow } from '@/components/ui';
import { pickImage, uploadImage } from '@/lib/media';
import { Icon } from '@/components/icon';
import { PersonBadges } from '@/screens/household-view';
import { toast } from '@/components/toast';
import { ImageViewer } from '@/components/image-viewer';
import { api, errorMessage } from '@/lib/api';
import { formatDate, todayIso } from '@/lib/format';
import { OrphanFileCard } from '@/screens/orphan-file-card';
import { EDUCATION, RELATION } from '@/lib/labels';
import { useMe, toActor } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

type Full = PersonCard & { detailLevel: 'full'; branchName: string | null; branchId: string | null; householdId: string | null; fatherId: string | null; fatherName: string | null; motherId: string | null; motherName: string | null; hasNationalId: boolean; occupation?: string | null; photoId?: string | null; notes?: string | null; marriages: { id: string; status: string; spouseName: string; spouseId: string; startDate: string | null }[]; achievements?: Achievements };
type Names = { detailLevel: 'names'; id: string; fullName: string; branchName: string | null; householdId: string | null; photoId?: string | null };
const MSTATUS: Record<string, string> = { active: 'قائم', divorced: 'منفصل (طلاق)', widowed: 'انتهى بالوفاة' };

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { me } = useMe(); const { c } = useTheme();
  const q = useQuery({ queryKey: ['person', id], queryFn: () => api<Full | Names>(`/persons/${id}`) });
  const [nid, setNid] = useState<string>(); const [nidBusy, setNidBusy] = useState(false);
  const revealId = async () => {
    setNidBusy(true);
    try { setNid((await api<{ nationalId: string }>(`/persons/${id}/national-id`)).nationalId); setTimeout(() => setNid(undefined), 30_000); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setNidBusy(false); }
  };
  const p = q.data;
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: p?.fullName ?? 'فرد' }} />
      {q.isLoading ? <SkeletonList count={2} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : p!.detailLevel === 'names' ? (
        <>
          <PhotoHeader personId={p!.id} name={p!.fullName} photoId={p!.photoId ?? null} />
          <Text variant="title" style={{ textAlign: 'center' }}>{p!.fullName}</Text>
          <Text color="muted">{p!.branchName}</Text>
          <Notice text="تظهر لك الأسماء فقط." />
          <ListRow icon="tree" title="شجرة العائلة" onPress={() => router.push(`/tree/${p!.id}`)} />
          {p!.householdId ? <Button variant="secondary" label="عرض الأسرة" onPress={() => router.push(`/household/${p!.householdId}`)} /> : null}
        </>
      ) : (() => {
        const f = p as Full;
        const canEdit = me?.role === 'high_committee' || (me?.role === 'branch_rep' && me.branchId === f.branchId);
        return (
          <>
            <PhotoHeader personId={f.id} name={f.fullName} photoId={f.photoId ?? null} managed={canEdit && f.gender === 'm' && f.vitalStatus !== 'alive'} />
            <Text variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{f.fullName}</Text>
            <View style={{ alignItems: 'center' }}><PersonBadges p={f} /></View>
            {canEdit && me?.photos && f.gender === 'm' && f.vitalStatus !== 'alive' ? <MemorialPhoto id={f.id} has={!!f.photoId} /> : null}
            <Card style={{ gap: 0, paddingVertical: space.xs }}>
              {[
                { icon: 'branch' as const, label: 'الفرع', value: f.branchName ?? '—' },
                f.relation ? { icon: 'household' as const, label: 'الصلة', value: RELATION[f.relation] } : null,
                { icon: 'calendar' as const, label: 'تاريخ الميلاد', value: f.birthDate ? formatDate(f.birthDate) : 'غير مسجل' },
                f.occupation ? { icon: 'idcard' as const, label: 'المهنة', value: f.occupation } : null,
                f.vitalStatus !== 'alive' ? { icon: (f.vitalStatus === 'martyr' ? 'martyr' : 'deceased') as 'martyr' | 'deceased', label: 'تاريخ الوفاة', value: f.deathDate ? formatDate(f.deathDate) : 'غير مسجل' } : null,
              ].filter((r) => r !== null).map((r, i, all) => <InfoRow key={r.label} icon={r.icon} label={r.label} value={r.value} last={i === all.length - 1} />)}
            </Card>
            {f.achievements && (f.achievements.quranHafiz || f.achievements.educationLevel || f.achievements.tawjihiYear) ? (
              <Card style={{ gap: space.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="pride" color={c.primary} /><Text variant="heading">الإنجازات</Text></View>
                {f.achievements.quranHafiz ? <Text>حافظ للقرآن الكريم</Text> : null}
                {f.achievements.educationLevel ? <Text>{EDUCATION[f.achievements.educationLevel]}{f.achievements.major ? ` · ${f.achievements.major}` : ''}</Text> : null}
                {f.achievements.tawjihiYear ? <Text>التوجيهي {f.achievements.tawjihiYear}{f.achievements.tawjihiAvg != null ? ` · المعدل ${f.achievements.tawjihiAvg}` : ''}</Text> : null}
              </Card>
            ) : null}
            {canEdit && f.notes ? (
              <Card style={{ gap: space.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="edit" color={c.muted} /><Text variant="heading">ملاحظات</Text></View>
                <Text color="muted" selectable>{f.notes}</Text>
                <Text variant="caption" color="muted">يراها المندوب واللجنة فقط</Text>
              </Card>
            ) : null}
            <ListRow icon="tree" title="شجرة العائلة" subtitle="الآباء والأبناء والإخوة" onPress={() => router.push(`/tree/${f.id}`)} />
            <SectionTitle>الوالدان</SectionTitle>
            <ParentRow child={f} role="father" canEdit={canEdit} />
            <ParentRow child={f} role="mother" canEdit={canEdit} />
            {canEdit && f.gender === 'f' && f.vitalStatus === 'alive' && !f.marriages.some((m) => m.status === 'active') ? (
              <Button variant="text" compact icon="widow" label="زوجها المتوفى غير مسجل؟ أضفه" testID="late-husband"
                onPress={() => router.push({ pathname: '/admin/late-husband', params: { id: f.id, name: f.fullName, fam: f.isFamilyMember ? '1' : '0' } })} />
            ) : null}
            {canEdit && f.vitalStatus === 'alive' && f.householdId && f.relation && f.relation !== 'head' ? (
              <Button variant="text" compact icon="household" label="تزوج أو انفصل؟ اجعله أسرة مستقلة" testID="own-household"
                onPress={() => router.push({ pathname: '/admin/own-household', params: { id: f.id, name: f.fullName } })} />
            ) : null}
            {f.marriages.length ? <><SectionTitle>الزواج</SectionTitle>{f.marriages.map((m) => <MarriageRow key={m.id} m={m} canEdit={canEdit} />)}</> : null}
            {f.hasNationalId ? (
              <Card style={{ gap: space.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="idcard" color={c.muted} /><Text variant="heading">رقم الهوية</Text></View>
                <Notice text="يراه المشرفون فقط. كل عرض له يُسجّل باسمك في سجل التدقيق، ويختفي بعد 30 ثانية." />
                {nid ? <Text variant="title" style={{ writingDirection: 'ltr', textAlign: 'center', letterSpacing: 2 }} selectable>{nid}</Text>
                  : <Button variant="secondary" icon="lock" label="إظهار رقم الهوية" onPress={revealId} busy={nidBusy} />}
              </Card>
            ) : null}
            {me && f.vitalStatus === 'alive' && (canReadHealth(toActor(me), f.branchId) || (me.householdId === f.householdId && (me.role === 'head' || me.role === 'member'))) ? <HealthCard id={f.id} gender={f.gender} canEdit={canEdit} /> : null}
            {/* D49: in the year after turning 18 the orphan page is gone but the file is kept; committees reach it here. */}
            {!isOrphan(f.orphanKind) && (me?.role === 'high_committee' || me?.role === 'orphans_committee') && f.vitalStatus === 'alive' && f.birthDate && ageOn(f.birthDate, todayIso()) === 18 ? <OrphanFileCard id={f.id} /> : null}
            {isOrphan(f.orphanKind) && (me?.role === 'high_committee' || me?.role === 'orphans_committee' || me?.role === 'branch_rep') ? (
              <Button icon="orphan" label="ملف اليتيم والكفالات" onPress={() => router.push(`/admin/orphan/${f.id}`)} />
            ) : null}
            {canEdit ? <Button variant="secondary" icon="edit" label="تعديل البيانات" onPress={() => router.push({ pathname: '/admin/person-edit', params: { id: f.id } })} /> : null}
          </>
        );
      })()}
    </Screen>
  );
}

/** D30: health is fetched only on tap, because every admin read is audited. */
function HealthCard({ id, gender, canEdit }: { id: string; gender: 'm' | 'f'; canEdit: boolean }) {
  const { c } = useTheme(); const [h, setH] = useState<PersonHealth>(); const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); try { setH(await api<PersonHealth>(`/persons/${id}/health`)); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); } };
  const items = h ? [h.chronicIllness && `مرض مزمن: ${h.chronicIllness}`, h.disability && `إعاقة: ${h.disability}`, h.warInjury && `إصابة حرب: ${h.warInjury}`, h.pregnantNow && (h.pregnancyMonth ? `حامل في الشهر ${h.pregnancyMonth}${h.pregnancyOverdue ? '، تجاوزت موعد الولادة' : ''}` : 'حامل'), h.nursing && 'مرضعة'].filter(Boolean) as string[] : [];
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="health" color={c.muted} /><Text variant="heading">الحالة الصحية</Text></View>
      {!h ? (
        <>
          <Notice text="بيانات حساسة. يُسجَّل اطلاع المشرفين عليها في سجل التدقيق." />
          <Button variant="secondary" icon="lock" label="عرض الحالة الصحية" onPress={load} busy={busy} />
        </>
      ) : (
        <>
          {h.needsReview ? <Notice icon="alert" text="منقولة من النظام القديم وتحتاج تأكيدًا." /> : null}
          {items.length ? items.map((t) => <Text key={t}>{t}</Text>) : <Text color="muted">لا حالات مسجلة.</Text>}
          {canEdit ? <Button variant="secondary" icon="edit" label="تعديل الحالة الصحية" onPress={() => router.push({ pathname: '/admin/health', params: { id, gender } })} /> : null}
        </>
      )}
    </Card>
  );
}

/** D46: a photo for a male martyr or deceased, set by the rep of the branch or the high committee, with the family's consent. */
function MemorialPhoto({ id, has }: { id: string; has: boolean }) {
  const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: ['person', id] }), qc.invalidateQueries({ queryKey: ['memorial'] })]);
  const change = async () => {
    const uri = await pickImage('memorial'); if (!uri) return;
    setBusy(true);
    try { await uploadImage(`/admin/persons/${id}/photo`, uri); await done(); toast('حُفظت صورة الذكرى', { tone: 'ok' }); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/admin/persons/${id}/photo`, { method: 'DELETE' }); await done(); toast('أُزيلت الصورة'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button variant="secondary" compact icon="edit" label={has ? 'تغيير صورة الذكرى' : 'إضافة صورة الذكرى'} busy={busy} onPress={change} />
        {has ? <Button variant="text" compact icon="delete" label="إزالة الصورة" disabled={busy} onPress={remove} /> : null}
      </View>
      <Text variant="caption" color="muted">أضف الصورة بموافقة الأهل. تظهر لأفراد العائلة المسجلين فقط.</Text>
    </View>
  );
}

/** Centred header: the photo (or initials), tap to open it full screen; members report it, the high committee removes it (D46). */
// managed: a memorial photo this user manages below (change/remove), so no report or second remove button here.
function PhotoHeader({ personId, name, photoId, managed }: { personId: string; name: string; photoId: string | null; managed?: boolean }) {
  const { me } = useMe(); const qc = useQueryClient(); const [open, setOpen] = useState(false);
  const report = (reason: string) => api('/reports', { body: { mediaId: photoId, reason } }).then(() => toast('وصل البلاغ، شكرًا لك', { tone: 'ok' }), (e) => toast(errorMessage(e), { tone: 'error' }));
  const remove = () => Alert.alert('إزالة الصورة؟', 'تُحذف الصورة نهائيًا ويُسجَّل ذلك باسمك.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'إزالة', style: 'destructive', onPress: () => api(`/admin/media/${photoId}`, { method: 'DELETE' }).then(() => { qc.invalidateQueries({ queryKey: ['person', personId] }); toast('أُزيلت الصورة'); }, (e) => toast(errorMessage(e), { tone: 'error' })) },
  ]);
  const own = me?.personId === personId;
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Pressable disabled={!photoId} onPress={() => setOpen(true)} accessibilityRole={photoId ? 'imagebutton' : undefined} accessibilityLabel={photoId ? `صورة ${name}، اضغط للتكبير` : undefined}>
        <Avatar name={name} size={96} photoId={photoId} />
      </Pressable>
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

type Marriage = { id: string; spouseId: string; spouseName: string; status: string };
/** Marriage row; the rep of the branch or the high committee can record a divorce or a marriage ended by death. */
/** D48: a parent row; reps of the person's branch and the high committee can link, change or unlink. */
function ParentRow({ child, role, canEdit }: { child: Full; role: 'father' | 'mother'; canEdit: boolean }) {
  const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const isFather = role === 'father';
  const parentId = isFather ? child.fatherId : child.motherId; const parentName = isFather ? child.fatherName : child.motherName;
  const open = () => router.push({ pathname: '/admin/parent-link', params: { id: child.id, role, name: child.fullName, gender: child.gender, fam: child.isFamilyMember ? '1' : '0' } });
  const unlink = () => Alert.alert('إلغاء الربط', `سيُفصل ${child.fullName} عن ${isFather ? (child.gender === 'f' ? 'أبيها' : 'أبيه') : (child.gender === 'f' ? 'أمها' : 'أمه')} ${parentName ?? ''}. لا يُحذف أحد من السجل.`, [
    { text: 'تراجع', style: 'cancel' },
    { text: 'إلغاء الربط', style: 'destructive', onPress: async () => {
      setBusy(true);
      try { await api(`/admin/persons/${child.id}/parents`, { method: 'PUT', body: { role, parentId: null } }); await qc.invalidateQueries(); toast('أُلغي الربط'); }
      catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
    } },
  ]);
  return (
    <View>
      <ListRow title={parentName ?? (isFather ? 'الأب غير مسجل' : 'الأم غير مسجلة')} subtitle={isFather ? 'الأب' : 'الأم'} onPress={parentId ? () => router.push(`/person/${parentId}`) : undefined} />
      {canEdit ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button variant="text" compact icon={parentId ? 'edit' : 'tree'} label={parentId ? 'تغيير' : 'ربط'} onPress={open} testID={`parent-${role}-link`} />
          {parentId ? <Button variant="text" compact icon="delete" label="إلغاء الربط" onPress={unlink} busy={busy} testID={`parent-${role}-unlink`} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function MarriageRow({ m, canEdit }: { m: Marriage; canEdit: boolean }) {
  const qc = useQueryClient();
  const set = (status: string) => api(`/admin/marriages/${m.id}`, { method: 'PATCH', body: { status, endDate: status === 'active' ? null : new Date().toISOString().slice(0, 10) } })
    .then(() => { qc.invalidateQueries({ queryKey: ['person'] }); qc.invalidateQueries({ queryKey: ['tree'] }); toast('حُفظت حالة الزواج'); }, (e) => toast(errorMessage(e), { tone: 'error' }));
  const change = () => Alert.alert(`حالة الزواج من ${m.spouseName}`, 'يُسجَّل التغيير باسمك في سجل التدقيق.',
    [{ text: 'إلغاء', style: 'cancel' as const }, ...(['active', 'divorced', 'widowed'] as const).filter((s) => s !== m.status).map((s) => ({ text: MSTATUS[s], onPress: () => set(s) }))]);
  return (
    <View>
      <ListRow title={m.spouseName} subtitle={MSTATUS[m.status] ?? m.status} onPress={() => router.push(`/person/${m.spouseId}`)} />
      {canEdit ? <Button variant="text" compact icon="edit" label="تغيير حالة الزواج" onPress={change} testID={`marriage-${m.id}`} /> : null}
    </View>
  );
}
