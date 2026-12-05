import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { GOVERNORATES, GOVERNORATE_LABELS, LIVING_STATUSES, LIVING_STATUS_LABELS, NEEDS, NEED_LABELS, householdStatusSchema, type HouseholdStatus } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Chip, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';
import { space } from '@/theme';

type Gov = (typeof GOVERNORATES)[number]; type St = (typeof LIVING_STATUSES)[number]; type Need = (typeof NEEDS)[number];

export default function StatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['status', id], queryFn: () => api<HouseholdStatus | null>(`/households/${id}/status`) });
  if (q.isLoading) return <Screen><SkeletonList count={2} /></Screen>;
  if (q.isError) return <Screen><Text color="danger">⚠ {errorMessage(q.error)}</Text></Screen>;
  return <StatusForm id={id} s={q.data ?? null} />;
}

/** D23: coarse area only. Never a street, house number or location from the phone. */
function StatusForm({ id, s }: { id: string; s: HouseholdStatus | null }) {
  const [gov, setGov] = useState<Gov | null>((s?.governorate as Gov) ?? null);
  const [area, setArea] = useState(s?.area ?? '');
  const [status, setStatus] = useState<St | null>((s?.status as St) ?? null);
  const [needs, setNeeds] = useState<Need[]>((s?.needs as Need[]) ?? []);
  const [note, setNote] = useState(s?.note ?? '');
  const f = useSubmit(householdStatusSchema, { path: `/households/${id}/status`, method: 'PUT', success: 'حُفظت الحالة', invalidate: [['status'], ['admin', 'needs']] });
  const toggle = (n: Need) => setNeeds((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]));
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ الحالة" onPress={() => f.submit({ governorate: gov, area: area.trim() || null, status, needs, note: note.trim() || null })} busy={f.busy} /></>}>
      <Notice icon="lock" text="تراها أسرتك ومندوب الفرع واللجنة فقط. اكتب المنطقة أو المخيم فقط، بلا عنوان تفصيلي." />
      <Choice label="المحافظة" value={gov} options={GOVERNORATES.map((g) => ({ value: g, label: GOVERNORATE_LABELS[g] }))} onChange={setGov} error={f.errors.governorate} />
      <Field label="المنطقة (اختياري)" value={area} onChangeText={setArea} error={f.errors.area} maxLength={40} placeholder="مثل: المواصي، مخيم النصيرات" hint="اسم الحي أو المخيم فقط" />
      <Choice label="مكان السكن الآن" value={status} options={LIVING_STATUSES.map((v) => ({ value: v, label: LIVING_STATUS_LABELS[v] }))} onChange={setStatus} error={f.errors.status} />
      <View style={{ gap: space.xs }} accessibilityLabel="الاحتياجات">
        <Text variant="label">الاحتياجات (اختر كل ما ينطبق)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{NEEDS.map((n) => <Chip key={n} label={NEED_LABELS[n]} selected={needs.includes(n)} onPress={() => toggle(n)} />)}</View>
      </View>
      <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} error={f.errors.note} multiline maxLength={300} hint="مثل: مريض يحتاج دواءً مزمنًا. بلا أسماء أدوية أو تشخيص تفصيلي." />
    </Screen>
  );
}
