import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Branch } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { FilterPicker, type HouseholdFilter } from '@/screens/filter-picker';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/hooks/use-me';

/** D32: add households to a campaign by what the registry knows. Already-added households are skipped. */
export default function CampaignRecipients() {
  const { id, branchId } = useLocalSearchParams<{ id: string; branchId?: string }>(); const { me } = useMe(); const qc = useQueryClient();
  const familyWide = !branchId && me?.role === 'high_committee';
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches'), enabled: familyWide });
  const [filter, setFilter] = useState<HouseholdFilter>({}); const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const r = await api<{ matched: number }>(`/admin/aid/campaigns/${id}/recipients`, { body: { filter } });
      await qc.invalidateQueries({ queryKey: ['admin'] });
      toast(r.matched ? `أُضيفت ${r.matched} أسرة (المضافة سابقًا لا تتكرر)` : 'لا أسر تطابق هذه التصفية');
      if (r.matched) router.back();
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button label="إضافة الأسر المطابقة" onPress={add} busy={busy} />}>
      <Notice icon="parcel" text={branchId ? 'تُضاف أسر فرع هذه الحملة فقط.' : 'اختر الأسر بالتصفية. دون تصفية تُضاف كل الأسر.'} />
      <FilterPicker value={filter} onChange={setFilter} branches={familyWide ? branches.data : undefined} />
      <Text variant="caption" color="muted">يمكنك حذف أي أسرة لم تستلم بعد من صفحة الحملة.</Text>
    </Screen>
  );
}
