// D52: a member who marries or separates becomes a household of their own. His wife and their children leave with him;
// he stops counting with his parents' household, and the link to his father stays in the tree.
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, ErrorState, ListRow, Notice, SectionTitle, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

type Movers = { wives: { id: string; fullName: string }[]; children: { id: string; fullName: string }[] };

export default function OwnHousehold() {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['own-household', id], queryFn: () => api<Movers>(`/admin/persons/${id}/own-household`) });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>(`/admin/persons/${id}/own-household`, { body: {} });
      await qc.invalidateQueries(); toast('أصبحت أسرة مستقلة'); router.replace(`/household/${r.id}`);
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button label="اجعلها أسرة مستقلة" onPress={save} busy={busy} disabled={!q.data} testID="own-household-save" />}>
      <Text variant="heading">{name} يصبح رب أسرة مستقلة</Text>
      <Notice icon="household" text="لن يُحسب بعد الآن مع أسرة والده، ويبقى ابنه في الشجرة. تبقى الأسرة الجديدة في الفرع نفسه، ويُسجَّل التغيير في سجل التدقيق." />
      {q.isLoading ? <SkeletonList count={2} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <Card>
          <SectionTitle>ينتقلون معه</SectionTitle>
          {q.data!.wives.length + q.data!.children.length === 0 ? <Text color="muted">لا أحد غيره. يمكن إضافة زوجته وأبنائه لاحقًا من صفحة الأسرة.</Text> : null}
          {q.data!.wives.map((w) => <ListRow key={w.id} icon="family" title={w.fullName} subtitle="زوجته" />)}
          {q.data!.children.map((k) => <ListRow key={k.id} icon="newborn" title={k.fullName} subtitle="من أبنائه" />)}
        </Card>
      )}
    </Screen>
  );
}
