// D49: a widow whose late husband is not in the registry. The rep adds him by name and status (deceased or martyr only),
// and can link the household's children who have no father recorded, so the census counts her as a widow and them as orphans.
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lateHusbandSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Chip, ErrorState, Notice, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { isIsoDate } from '@/lib/format';
import { space } from '@/theme';

type Kid = { id: string; fullName: string; birthDate: string | null };

export default function LateHusband() {
  const { id, name, fam } = useLocalSearchParams<{ id: string; name: string; fam?: string }>();
  const qc = useQueryClient();
  const kids = useQuery({ queryKey: ['late-husband-kids', id], queryFn: () => api<Kid[]>(`/admin/persons/${id}/late-husband`) });
  const [fullName, setFullName] = useState(''); const [vital, setVital] = useState<'deceased' | 'martyr' | null>(null); const [date, setDate] = useState('');
  // A widow from outside the family was most likely married into it, and the reverse.
  const [family, setFamily] = useState<'yes' | 'no'>(fam === '1' ? 'no' : 'yes');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const selected = picked ?? (kids.data ?? []).map((k) => k.id);

  const save = () => {
    const r = lateHusbandSchema.safeParse({ fullName, vitalStatus: vital ?? undefined, deathDate: date || null, isFamilyMember: family === 'yes', childIds: selected });
    const e: Record<string, string> = {};
    if (!r.success) r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; });
    if (date && !isIsoDate(date)) e.deathDate = 'اكتب التاريخ بالشكل 2024-01-31';
    setErrors(e);
    if (Object.keys(e).length || !r.success) return;
    const names = (kids.data ?? []).filter((k) => selected.includes(k.id)).map((k) => k.fullName);
    Alert.alert('إضافة الزوج', `${name} ← زوجها ${r.data.fullName} (${r.data.vitalStatus === 'martyr' ? 'شهيد' : 'متوفى'})${names.length ? `\nويُسجَّل أبًا لـ: ${names.join('، ')}` : ''}`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'أضف', onPress: async () => {
        setBusy(true);
        try { await api(`/admin/persons/${id}/late-husband`, { body: r.data }); await qc.invalidateQueries(); toast('أُضيف الزوج'); router.back(); }
        catch (err) { toast(errorMessage(err), { tone: 'error' }); } finally { setBusy(false); }
      } },
    ]);
  };

  return (
    <Screen footer={<Button label="أضف الزوج" onPress={save} busy={busy} testID="late-husband-save" />}>
      <Notice icon="widow" text="لزوجة أرملة زوجها غير مسجل في السجل. يُضاف بالاسم والحالة، دون أسرة، ويتبع فرعها." />
      <Field label="اسم الزوج الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} />
      <Choice label="الحالة" value={vital} onChange={setVital} error={errors.vitalStatus} options={[{ value: 'martyr', label: 'شهيد' }, { value: 'deceased', label: 'متوفى' }]} />
      <Field label="تاريخ الوفاة (اختياري)" value={date} onChangeText={setDate} error={errors.deathDate} placeholder="2024-01-31" keyboardType="numbers-and-punctuation" style={{ writingDirection: 'ltr' }} hint="السنة-الشهر-اليوم" />
      <Choice label="هل هو من العائلة؟" value={family} onChange={setFamily} options={[{ value: 'yes', label: 'من العائلة' }, { value: 'no', label: 'من خارج العائلة' }]} />
      <Text variant="label">أبناؤه في الأسرة</Text>
      {kids.isLoading ? <SkeletonList count={1} /> : kids.isError ? <ErrorState message={errorMessage(kids.error)} onRetry={() => kids.refetch()} />
        : kids.data!.length === 0 ? <Text variant="caption" color="muted">لا أبناء في الأسرة بلا أب مسجل.</Text>
        : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {kids.data!.map((k) => <Chip key={k.id} label={k.fullName} selected={selected.includes(k.id)} onPress={() => setPicked(selected.includes(k.id) ? selected.filter((x) => x !== k.id) : [...selected, k.id])} />)}
            </View>
            <Text variant="caption" color="muted">ألغِ اختيار من ليس من أبنائه.</Text>
          </>
        )}
    </Screen>
  );
}
