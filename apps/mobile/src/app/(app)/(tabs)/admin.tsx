import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Census } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Chip, ChipRow, ErrorState, ListRow, SectionTitle, StatTile, Skeleton, Notice } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';
import { space } from '@/theme';

export default function AdminHome() {
  const { me, isAdmin } = useMe(); const [branchId, setBranchId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin', 'census', branchId], queryFn: () => api<Census>(`/admin/census${branchId ? `?branchId=${branchId}` : ''}`) });
  const all = useQuery({ queryKey: ['admin', 'census', null], queryFn: () => api<Census>('/admin/census'), enabled: me?.role !== 'branch_rep' });
  const t = q.data?.totals; const role = me?.role;
  const orphansAccess = role === 'high_committee' || role === 'orphans_committee' || role === 'branch_rep';
  const sponsorsAccess = role === 'high_committee' || role === 'orphans_committee';
  if (me && !isAdmin) return <Redirect href="/" />; // hidden tab; also turns away a direct link
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {role !== 'branch_rep' && all.data && all.data.branches.length > 1 ? (
        <View style={{ marginHorizontal: -space.lg }}><ChipRow>
          <Chip label="كل الفروع" selected={!branchId} onPress={() => setBranchId(null)} />
          {all.data.branches.map((b) => <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setBranchId(b.id)} />)}
        </ChipRow></View>
      ) : role === 'branch_rep' ? <Text color="muted">فرعك: {me?.branchName}</Text> : null}
      {q.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel="جارٍ تحميل الأرقام">{[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, minWidth: 140, gap: 8, padding: space.md }}><Skeleton width={60} height={28} /><Skeleton width={80} /></View>)}</View>
      ) : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          {t && t.people === 0 ? <Notice icon="census" text="لا توجد بيانات في السجل بعد. ستظهر الأرقام بعد إضافة الأسر أو استيراد قاعدة البيانات." /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <StatTile value={t!.households} label="الأسر" icon="household" />
            <StatTile value={t!.people} label="الأفراد (أحياء)" icon="family" />
            <StatTile value={t!.widows} label="الأرامل" icon="widow" />
            <StatTile value={t!.orphans} label="الأيتام" icon="orphan" onPress={orphansAccess ? () => router.push('/admin/orphans') : undefined} />
          </View>
          {orphansAccess ? (
            <>
              <StatTile tone="accent" value={t!.unsponsored} label="أيتام غير مكفولين" icon="unsponsored" onPress={() => router.push({ pathname: '/admin/orphans', params: { sponsored: 'no' } })} />
              {t!.endingSoon ? <StatTile tone="warning" value={t!.endingSoon} label="كفالات تنتهي خلال 30 يومًا" icon="calendar" onPress={() => router.push('/admin/orphans')} /> : null}
            </>
          ) : null}
          {!branchId && q.data!.branches.length > 1 ? (
            <>
              <SectionTitle>حسب الفرع</SectionTitle>
              {q.data!.branches.map((b) => <ListRow key={b.id} icon="branch" title={b.name} subtitle={`${b.households} أسرة · ${b.people} فرد · ${b.orphans} يتيم · ${b.unsponsored} غير مكفول`} onPress={() => setBranchId(b.id)} />)}
            </>
          ) : null}
        </>
      )}
      <SectionTitle>الإدارة</SectionTitle>
      {role !== 'orphans_committee' ? <ListRow icon="approve" title="طلبات الانضمام والتعديل" onPress={() => router.push('/admin/requests')} /> : null}
      {orphansAccess ? <ListRow icon="orphan" title="الأيتام" onPress={() => router.push('/admin/orphans')} /> : null}
      {sponsorsAccess ? <ListRow icon="org" title="الكافلون" onPress={() => router.push('/admin/sponsors')} /> : null}
      <ListRow icon="aid" title="السكن والاحتياجات" subtitle="أين الأسر الآن وما تحتاجه، وأعمار الأطفال" onPress={() => router.push('/admin/needs')} />
      <ListRow icon="parcel" title="توزيع المساعدات" subtitle="الحملات، من استلم ومن لم يحضر" onPress={() => router.push('/admin/campaigns')} />
      <ListRow icon="aid" title="طلبات المساعدة" subtitle="طلبات أرباب الأسر: مالية، طبية، أضرار" onPress={() => router.push('/admin/aid-requests')} />
      <ListRow icon="checklist" title="اكتمال البيانات" subtitle="الأسر التي ينقصها هاتف أو حالة سكن أو تاريخ ميلاد" onPress={() => router.push('/admin/completeness')} />
      {role === 'high_committee' || role === 'branch_rep' ? <ListRow icon="bell" title="إشعار موجّه" subtitle="لفرع أو لأسر بالتصفية" onPress={() => router.push('/admin/notify')} /> : null}
      {role === 'high_committee' || role === 'branch_rep' ? <ListRow icon="add" title="رمز دعوة للانضمام" onPress={() => router.push('/admin/invite')} /> : null}
      {role === 'high_committee' || role === 'branch_rep' ? <ListRow icon="lock" title="السماح بجهاز جديد" subtitle="لمن لم يستطع الدخول بالأسئلة" onPress={() => router.push('/admin/device-grant')} /> : null}
      {role === 'high_committee' ? (
        <>
          <ListRow icon="branch" title="إضافة فرع" onPress={() => router.push('/admin/branch-new')} />
          <ListRow icon="provider" title="المستخدمون والصلاحيات" onPress={() => router.push('/admin/users')} />
          <ListRow icon="report" title="البلاغات" onPress={() => router.push('/admin/reports')} />
          <ListRow icon="audit" title="سجل التدقيق" onPress={() => router.push('/admin/audit')} />
          <ListRow icon="export" title="تصدير البيانات (Excel / CSV)" onPress={() => router.push('/admin/export')} />
        </>
      ) : null}
      <Text variant="caption" color="muted">بيانات الإدارة لا تُحفظ على الجهاز، وتحتاج اتصالًا بالإنترنت.</Text>
    </Screen>
  );
}
