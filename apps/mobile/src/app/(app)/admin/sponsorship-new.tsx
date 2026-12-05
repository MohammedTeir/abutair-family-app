import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { sponsorshipSchema, CURRENCIES, type Sponsor } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { Choice } from '@/components/choice';
import { SkeletonList, ErrorState } from '@/components/ui';
import { useSubmit } from '@/hooks/use-submit';
import { api, errorMessage } from '@/lib/api';
import { FREQ } from '@/lib/labels';
import { todayIso } from '@/lib/format';
import { space } from '@/theme';

export default function NewSponsorship() {
  const { orphanId } = useLocalSearchParams<{ orphanId: string }>();
  const sponsors = useQuery({ queryKey: ['admin', 'sponsors'], queryFn: () => api<Sponsor[]>('/admin/sponsors') });
  const [sponsorId, setSponsorId] = useState<string>(); const [amount, setAmount] = useState(''); const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>('ILS');
  const [frequency, setFrequency] = useState<'monthly' | 'quarterly' | 'yearly' | 'once'>('monthly'); const [start, setStart] = useState(todayIso()); const [end, setEnd] = useState('');
  const amountRef = useRef<InputRef>(null); const startRef = useRef<InputRef>(null); const endRef = useRef<InputRef>(null);
  const f = useSubmit(sponsorshipSchema, { path: '/admin/sponsorships', success: 'أُضيفت الكفالة', onInvalid: (k) => (k === 'amount' ? amountRef : k === 'startDate' ? startRef : k === 'endDate' ? endRef : null)?.current?.focus() });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ الكفالة" icon="sponsored" onPress={() => f.submit({ orphanId, sponsorId, amount: Number(amount.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))), currency, frequency, startDate: start, endDate: end || null })} busy={f.busy} /></>}>
      {sponsors.isLoading ? <SkeletonList count={1} /> : sponsors.isError ? <ErrorState message={errorMessage(sponsors.error)} onRetry={() => sponsors.refetch()} /> : (
        <>
          <Choice label="الكافل" value={sponsorId} options={sponsors.data!.map((s) => ({ value: s.id, label: s.name }))} onChange={setSponsorId} error={f.errors.sponsorId} />
          <Button compact variant="text" icon="add" label="كافل جديد" onPress={() => router.push('/admin/sponsor-new')} />
        </>
      )}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}><Field ref={amountRef} label="المبلغ" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={f.errors.amount} style={{ textAlign: 'left', writingDirection: 'ltr' }} /></View>
      </View>
      <Choice label="العملة" value={currency} options={CURRENCIES.map((c) => ({ value: c, label: ({ ILS: 'شيكل', USD: 'دولار', JOD: 'دينار', EUR: 'يورو' } as const)[c] }))} onChange={setCurrency} />
      <Choice label="الدورية" value={frequency} options={(['monthly', 'quarterly', 'yearly', 'once'] as const).map((v) => ({ value: v, label: FREQ[v] }))} onChange={setFrequency} />
      <Field ref={startRef} label="تاريخ البداية" value={start} onChangeText={setStart} error={f.errors.startDate} placeholder="2026-01-31" hint="السنة-الشهر-اليوم" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
      <Field ref={endRef} label="تاريخ النهاية (اختياري)" value={end} onChangeText={setEnd} error={f.errors.endDate} placeholder="2027-01-31" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
    </Screen>
  );
}
