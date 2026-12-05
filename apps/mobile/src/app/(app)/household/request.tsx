import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { changeRequestSchema, type HouseholdDetail } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Chip, Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { useOutbox, newClientId } from '@/lib/outbox';
import { api } from '@/lib/api';
import { CHANGE_KIND } from '@/lib/labels';
import { isIsoDate } from '@/lib/format';
import { space } from '@/theme';

type Kind = 'add_newborn' | 'record_death' | 'marriage';
/** Sensitive changes go to the branch rep for approval (DESIGN §2). Works offline: queued in the outbox. */
export default function ChangeRequest() {
  const h = useQuery({ queryKey: ['my-household'], queryFn: () => api<HouseholdDetail | null>('/my-household') }).data;
  const members = h ? [h.head, ...h.houses.flatMap((x) => x.members), ...h.others].filter((p): p is NonNullable<typeof p> => !!p && p.vitalStatus === 'alive') : [];
  const wives = h?.houses.filter((x) => x.motherId) ?? [];
  const [kind, setKind] = useState<Kind>('add_newborn');
  const [fullName, setFullName] = useState(''); const [gender, setGender] = useState<'m' | 'f'>('m'); const [date, setDate] = useState('');
  const [motherId, setMotherId] = useState<string | null>(null); const [personId, setPersonId] = useState<string>(); const [vital, setVital] = useState<'deceased' | 'martyr'>('deceased');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<InputRef>(null); const dateRef = useRef<InputRef>(null);
  const submit = () => {
    const payload = kind === 'add_newborn' ? { fullName, gender, birthDate: date, motherId }
      : kind === 'record_death' ? { personId, vitalStatus: vital, deathDate: date }
      : { wifeName: fullName, wifePersonId: null, startDate: date || null };
    const r = changeRequestSchema.safeParse({ kind, payload });
    const e: Record<string, string> = {};
    if (!r.success) r.error.issues.forEach((i) => { const k = String(i.path[1] ?? i.path[0]); e[k] ??= i.message; });
    if ((kind !== 'marriage' || date) && date && !isIsoDate(date)) e.birthDate = e.deathDate = e.startDate = 'اكتب التاريخ بالشكل 2026-01-31';
    if (kind === 'record_death' && !personId) e.personId = 'اختر الفرد';
    setErrors(e);
    if (Object.keys(e).length) { if (e.fullName || e.wifeName) nameRef.current?.focus(); else if (e.birthDate || e.deathDate || e.startDate) dateRef.current?.focus(); return; }
    useOutbox.getState().add({ id: newClientId(), kind: 'change', path: '/change-requests', body: r.data as unknown as Record<string, unknown>, createdAt: new Date().toISOString() });
    toast('أُرسل الطلب إلى مندوب الفرع'); router.back();
  };
  const dateErr = errors.birthDate ?? errors.deathDate ?? errors.startDate;
  return (
    <Screen footer={<Button label="أرسل الطلب" onPress={submit} />}>
      <Notice icon="approve" text="يراجع مندوب الفرع الطلب قبل تعديل السجل. ستصلك نتيجة المراجعة." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(['add_newborn', 'record_death', 'marriage'] as Kind[]).map((k) => <Chip key={k} label={CHANGE_KIND[k]} selected={kind === k} onPress={() => { setKind(k); setErrors({}); }} />)}
      </View>
      {kind === 'add_newborn' || kind === 'marriage' ? (
        <Field ref={nameRef} label={kind === 'marriage' ? 'اسم الزوجة الرباعي' : 'اسم المولود الرباعي'} value={fullName} onChangeText={setFullName} error={errors.fullName ?? errors.wifeName} />
      ) : null}
      {kind === 'add_newborn' ? (
        <>
          <Text variant="label">الجنس</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}><Chip label="ذكر" selected={gender === 'm'} onPress={() => setGender('m')} /><Chip label="أنثى" selected={gender === 'f'} onPress={() => setGender('f')} /></View>
          {wives.length ? <><Text variant="label">الأم</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{wives.map((w) => <Chip key={w.id} label={w.motherName ?? 'الزوجة'} selected={motherId === w.motherId} onPress={() => setMotherId(w.motherId)} />)}</View></> : null}
        </>
      ) : null}
      {kind === 'record_death' ? (
        <>
          <Text variant="label">الفرد</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{members.map((p) => <Chip key={p.id} label={p.fullName} selected={personId === p.id} onPress={() => setPersonId(p.id)} />)}</View>
          {errors.personId ? <Text variant="caption" color="danger">⚠ {errors.personId}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}><Chip label="متوفى" selected={vital === 'deceased'} onPress={() => setVital('deceased')} /><Chip label="شهيد" selected={vital === 'martyr'} onPress={() => setVital('martyr')} /></View>
        </>
      ) : null}
      <Field ref={dateRef} label={kind === 'add_newborn' ? 'تاريخ الميلاد' : kind === 'record_death' ? 'تاريخ الوفاة' : 'تاريخ الزواج (اختياري)'} value={date} onChangeText={setDate}
        error={dateErr} placeholder="2026-01-31" keyboardType="numbers-and-punctuation" style={{ textAlign: 'left', writingDirection: 'ltr' }} hint="السنة-الشهر-اليوم" />
    </Screen>
  );
}
