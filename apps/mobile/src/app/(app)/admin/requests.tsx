import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { RequestRow } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, Chip, ChipRow, EmptyState, ErrorState, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { Icon } from '@/components/icon';
import { useTheme } from '@/hooks/use-theme';
import { radius, space } from '@/theme';

function describe(r: RequestRow): string | null {
  const p = r.payload as Record<string, string | null> | undefined;
  if (r.detail) return r.detail;
  if (!p) return null;
  if (r.kind === 'add_newborn') return `${p.fullName} · ${p.gender === 'f' ? 'أنثى' : 'ذكر'} · ${p.birthDate}`;
  if (r.kind === 'record_death') return `${p.vitalStatus === 'martyr' ? 'شهيد' : 'متوفى'} · ${p.deathDate}`;
  if (r.kind === 'marriage') return `الزوجة: ${p.wifeName}${p.startDate ? ` · ${p.startDate}` : ''}`;
  return null;
}

export default function Requests() {
  const qc = useQueryClient(); const [busy, setBusy] = useState<string>(); const { c } = useTheme();
  const [kind, setKind] = useState<'all' | 'join' | 'change'>('all'); const [branch, setBranch] = useState('all');
  const q = useQuery({ queryKey: ['admin', 'requests'], queryFn: () => api<RequestRow[]>('/admin/requests') });
  const branchNames = Array.from(new Set((q.data ?? []).map((r) => r.branchName).filter((name): name is string => !!name)));
  const visible = (q.data ?? []).filter((r) => (kind === 'all' || r.type === kind) && (branch === 'all' || r.branchName === branch));
  const decide = async (r: RequestRow, decision: 'approve' | 'reject') => {
    setBusy(r.id + decision);
    try {
      await api(`/admin/requests/${r.type}/${r.id}/decide`, { body: { decision } });
      qc.setQueryData<RequestRow[]>(['admin', 'requests'], (old) => old?.filter((x) => x.id !== r.id));
      qc.invalidateQueries({ queryKey: ['admin'] }); qc.invalidateQueries({ queryKey: ['branch-households'] });
      toast(decision === 'approve' ? 'تمت الموافقة' : 'تم الرفض');
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(undefined); }
  };
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <ChipRow>
        <Chip label="كل الطلبات" selected={kind === 'all'} onPress={() => setKind('all')} />
        <Chip label="طلبات الانضمام" selected={kind === 'join'} onPress={() => setKind('join')} />
        <Chip label="طلبات التعديل" selected={kind === 'change'} onPress={() => setKind('change')} />
      </ChipRow>
      <ChipRow>
        <Chip label="كل الفروع" selected={branch === 'all'} onPress={() => setBranch('all')} />
        {branchNames.map((name) => <Chip key={name} label={name} selected={branch === name} onPress={() => setBranch(name)} />)}
      </ChipRow>
      {q.isLoading ? <SkeletonList /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : visible.length === 0 ? <EmptyState icon="approve" title="لا طلبات مطابقة" body="تظهر هنا طلبات الانضمام وطلبات تعديل السجل." />
        : visible.map((r) => (
          <Card key={r.id} style={[{ gap: space.xs }, r.kbaWeak && { borderColor: c.danger, borderWidth: 2 }]}>
            <Text variant="heading">{r.title}</Text>
            {r.kbaWeak ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1.5, borderColor: c.danger, borderRadius: radius.card, padding: space.sm }}>
                <Icon name="alert" size={18} color={c.danger} />
                <Text variant="label" color="danger" style={{ flex: 1 }}>إجاباته لا تطابق السجل، تأكد منه قبل الموافقة</Text>
              </View>
            ) : null}
            {r.dupes ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1.5, borderColor: c.border, borderRadius: radius.card, padding: space.sm }}>
                <Icon name="phone" size={18} color={c.text} />
                <Text variant="label" style={{ flex: 1 }}>{r.dupes === 1 ? 'لهذا الرقم طلب آخر معلق. اختر الطلب الصحيح، والآخر يُغلق تلقائيًا' : `لهذا الرقم ${r.dupes} طلبات أخرى معلقة. اختر الطلب الصحيح، والباقي يُغلق تلقائيًا`}</Text>
              </View>
            ) : null}
            <Text color="muted">{r.subtitle}</Text>
            {describe(r) ? <Text>{describe(r)}</Text> : null}
            <Text variant="caption" color="muted">{r.branchName} · {relativeTime(r.createdAt)}</Text>
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
              <View style={{ flex: 1 }}><Button label="موافقة" icon="approve" haptic onPress={() => decide(r, 'approve')} busy={busy === r.id + 'approve'} disabled={!!busy} /></View>
              <View style={{ flex: 1 }}><Button label="رفض" icon="reject" variant="secondary" onPress={() => decide(r, 'reject')} busy={busy === r.id + 'reject'} disabled={!!busy} /></View>
            </View>
          </Card>
        ))}
    </Screen>
  );
}
