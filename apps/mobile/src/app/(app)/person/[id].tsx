import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Achievements, PersonCard, PersonHealth } from '@abutair/shared';
import { canReadHealth, isOrphan } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Avatar, Card, ErrorState, Notice, SkeletonList, SectionTitle, ListRow } from '@/components/ui';
import { pickImage, uploadImage } from '@/lib/media';
import { Icon } from '@/components/icon';
import { PersonBadges } from '@/screens/household-view';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { EDUCATION, RELATION } from '@/lib/labels';
import { useMe, toActor } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

type Full = PersonCard & { detailLevel: 'full'; branchName: string | null; branchId: string | null; householdId: string | null; fatherId: string | null; fatherName: string | null; motherId: string | null; motherName: string | null; hasNationalId: boolean; occupation?: string | null; photoId?: string | null; marriages: { id: string; status: string; spouseName: string; spouseId: string; startDate: string | null }[]; achievements?: Achievements };
type Names = { detailLevel: 'names'; id: string; fullName: string; branchName: string | null; householdId: string | null; photoId?: string | null };
const MSTATUS: Record<string, string> = { active: 'قائم', divorced: 'منفصل', widowed: 'انتهى بالوفاة' };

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
          {p!.photoId ? <Avatar name={p!.fullName} size={96} photoId={p!.photoId} /> : null}
          <Text variant="title">{p!.fullName}</Text>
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
            {f.photoId ? <Avatar name={f.fullName} size={96} photoId={f.photoId} /> : null}
            <Text variant="title" accessibilityRole="header">{f.fullName}</Text>
            <PersonBadges p={f} />
            {canEdit && me?.photos && f.gender === 'm' && f.vitalStatus !== 'alive' ? <MemorialPhoto id={f.id} has={!!f.photoId} /> : null}
            <Card style={{ gap: space.xs }}>
              <Text>الفرع: {f.branchName ?? '—'}</Text>
              {f.relation ? <Text>الصلة: {RELATION[f.relation]}</Text> : null}
              <Text>تاريخ الميلاد: {f.birthDate ? formatDate(f.birthDate) : 'غير مسجل'}</Text>
              {f.occupation ? <Text>المهنة: {f.occupation}</Text> : null}
              {f.vitalStatus !== 'alive' ? <Text>تاريخ الوفاة: {f.deathDate ? formatDate(f.deathDate) : 'غير مسجل'}</Text> : null}
            </Card>
            {f.achievements && (f.achievements.quranHafiz || f.achievements.educationLevel || f.achievements.tawjihiYear) ? (
              <Card style={{ gap: space.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="pride" color={c.primary} /><Text variant="heading">الإنجازات</Text></View>
                {f.achievements.quranHafiz ? <Text>حافظ للقرآن الكريم</Text> : null}
                {f.achievements.educationLevel ? <Text>{EDUCATION[f.achievements.educationLevel]}{f.achievements.major ? ` · ${f.achievements.major}` : ''}</Text> : null}
                {f.achievements.tawjihiYear ? <Text>التوجيهي {f.achievements.tawjihiYear}{f.achievements.tawjihiAvg != null ? ` · المعدل ${f.achievements.tawjihiAvg}` : ''}</Text> : null}
              </Card>
            ) : null}
            <ListRow icon="tree" title="شجرة العائلة" subtitle="الآباء والأبناء والإخوة" onPress={() => router.push(`/tree/${f.id}`)} />
            <SectionTitle>الوالدان</SectionTitle>
            <ListRow title={f.fatherName ?? 'الأب غير مسجل'} subtitle="الأب" onPress={f.fatherId ? () => router.push(`/person/${f.fatherId}`) : undefined} />
            <ListRow title={f.motherName ?? 'الأم غير مسجلة'} subtitle="الأم" onPress={f.motherId ? () => router.push(`/person/${f.motherId}`) : undefined} />
            {f.marriages.length ? <><SectionTitle>الزواج</SectionTitle>{f.marriages.map((m) => <ListRow key={m.id} title={m.spouseName} subtitle={MSTATUS[m.status] ?? m.status} onPress={() => router.push(`/person/${m.spouseId}`)} />)}</> : null}
            {f.hasNationalId ? (
              <Card style={{ gap: space.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="idcard" color={c.muted} /><Text variant="heading">رقم الهوية</Text></View>
                <Notice text="يراه المشرفون فقط. كل عرض له يُسجّل باسمك في سجل التدقيق، ويختفي بعد ٣٠ ثانية." />
                {nid ? <Text variant="title" style={{ writingDirection: 'ltr', textAlign: 'center', letterSpacing: 2 }} selectable>{nid}</Text>
                  : <Button variant="secondary" icon="lock" label="إظهار رقم الهوية" onPress={revealId} busy={nidBusy} />}
              </Card>
            ) : null}
            {me && f.vitalStatus === 'alive' && (canReadHealth(toActor(me), f.branchId) || (me.householdId === f.householdId && (me.role === 'head' || me.role === 'member'))) ? <HealthCard id={f.id} gender={f.gender} canEdit={canEdit} /> : null}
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
  const items = h ? [h.chronicIllness && `مرض مزمن: ${h.chronicIllness}`, h.disability && `إعاقة: ${h.disability}`, h.warInjury && `إصابة حرب: ${h.warInjury}`, h.pregnant && 'حامل'].filter(Boolean) as string[] : [];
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
