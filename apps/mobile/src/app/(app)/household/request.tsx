import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { changeRequestSchema, type HouseholdDetail, type ParentCandidate } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Chip, Notice, Card } from '@/components/ui';
import { ParentSearch, chainPreview } from '@/components/parent-search';
import { toast } from '@/components/toast';
import { useOutbox, newClientId } from '@/lib/outbox';
import { api, errorMessage } from '@/lib/api';
import { CHANGE_KIND, EDUCATION } from '@/lib/labels';
import { isIsoDate } from '@/lib/format';
import { space } from '@/theme';

type Kind = 'add_newborn' | 'record_death' | 'marriage' | 'achievement' | 'link_parent';
type Level = 'diploma' | 'bachelor' | 'master' | 'phd';
/** Sensitive changes go to the branch rep for approval (DESIGN §2). Works offline: queued in the outbox. */
export default function ChangeRequest() {
  const h = useQuery({ queryKey: ['my-household'], queryFn: () => api<HouseholdDetail | null>('/my-household') }).data;
  const members = h ? [h.head, ...h.houses.flatMap((x) => x.members), ...h.others].filter((p): p is NonNullable<typeof p> => !!p && p.vitalStatus === 'alive') : [];
  const wives = h?.houses.filter((x) => x.motherId) ?? [];
  // Linking a parent concerns anyone in the household, the departed included.
  const everyone = h ? [h.head, ...h.houses.flatMap((x) => x.members), ...h.others].filter((p): p is NonNullable<typeof p> => !!p) : [];
  const [kind, setKind] = useState<Kind>('add_newborn');
  const [fullName, setFullName] = useState(''); const [gender, setGender] = useState<'m' | 'f'>('m'); const [date, setDate] = useState('');
  const [motherId, setMotherId] = useState<string | null>(null); const [personId, setPersonId] = useState<string>(); const [vital, setVital] = useState<'deceased' | 'martyr'>('deceased');
  const [level, setLevel] = useState<Level | null>(null); const [major, setMajor] = useState(''); const [hafiz, setHafiz] = useState(false); const [tYear, setTYear] = useState(''); const [tAvg, setTAvg] = useState('');
  const [role, setRole] = useState<'father' | 'mother'>('father'); const [pq, setPq] = useState(''); const [parent, setParent] = useState<ParentCandidate | null>(null);
  const [unregistered, setUnregistered] = useState(false); const [pVital, setPVital] = useState<'alive' | 'deceased' | 'martyr' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<InputRef>(null); const dateRef = useRef<InputRef>(null);
  const [sending, setSending] = useState(false);
  const submit = async () => {
    const payload = kind === 'add_newborn' ? { fullName, gender, birthDate: date, motherId }
      : kind === 'record_death' ? { personId, vitalStatus: vital, deathDate: date }
      : kind === 'link_parent' ? (unregistered ? { personId, role, parentName: fullName, vitalStatus: pVital } : { personId, role, parentId: parent?.id ?? null })
      : kind === 'achievement' ? { personId, ...(level ? { educationLevel: level, major: major.trim() || null } : {}), ...(hafiz ? { quranHafiz: true } : {}), ...(tYear ? { tawjihiYear: Number(tYear), tawjihiAvg: tAvg ? Number(tAvg.replace(',', '.')) : null } : {}) }
      : { wifeName: fullName, wifePersonId: null, startDate: date || null };
    const r = changeRequestSchema.safeParse({ kind, payload });
    const e: Record<string, string> = {};
    if (!r.success) r.error.issues.forEach((i) => { const k = String(i.path[1] ?? i.path[0]); e[k] ??= i.message; });
    if (kind !== 'achievement' && kind !== 'link_parent' && (kind !== 'marriage' || date) && date && !isIsoDate(date)) e.birthDate = e.deathDate = e.startDate = 'اكتب التاريخ بالشكل 2026-01-31';
    if ((kind === 'record_death' || kind === 'achievement' || kind === 'link_parent') && !personId) e.personId = 'اختر الفرد';
    if (kind === 'link_parent' && !unregistered && !parent) e.parentId = role === 'father' ? 'اختر الأب من نتائج البحث، أو اختر أنه غير مسجل' : 'اختر الأم من نتائج البحث، أو اختر أنها غير مسجلة';
    if (kind === 'achievement' && !level && !hafiz && !tYear) e._ = 'اختر إنجازًا واحدًا على الأقل';
    if (kind === 'achievement' && tAvg && !tYear) e.tawjihiYear = 'اكتب سنة التوجيهي';
    if (kind === 'achievement' && tYear && !/^\d{4}$/.test(tYear)) e.tawjihiYear = 'اكتب السنة بأربعة أرقام، مثل 2025';
    if (kind === 'achievement' && tAvg && Number.isNaN(Number(tAvg.replace(',', '.')))) e.tawjihiAvg = 'اكتب المعدل أرقامًا، مثل 97.4';
    setErrors(e);
    if (Object.keys(e).length) { if (e.fullName || e.wifeName) nameRef.current?.focus(); else if (e.birthDate || e.deathDate || e.startDate) dateRef.current?.focus(); return; }
    if (kind === 'link_parent') {
      // Sent now, not queued: the server may refuse the link (a loop, ages), and the head must see why. The search needs the network anyway.
      setSending(true);
      try { await api('/change-requests', { body: r.data }); toast('أُرسل الطلب إلى مندوب الفرع'); router.back(); }
      catch (err) { setErrors({ _: errorMessage(err) }); } finally { setSending(false); }
      return;
    }
    useOutbox.getState().add({ id: newClientId(), kind: 'change', path: '/change-requests', body: r.data as unknown as Record<string, unknown>, createdAt: new Date().toISOString() });
    toast('أُرسل الطلب إلى مندوب الفرع'); router.back();
  };
  const dateErr = errors.birthDate ?? errors.deathDate ?? errors.startDate;
  return (
    <Screen footer={<Button label="أرسل الطلب" onPress={submit} busy={sending} />}>
      <Notice icon="approve" text="يراجع مندوب الفرع الطلب قبل تعديل السجل. ستصلك نتيجة المراجعة." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(['add_newborn', 'record_death', 'marriage', 'achievement', 'link_parent'] as Kind[]).map((k) => <Chip key={k} label={CHANGE_KIND[k]} selected={kind === k} onPress={() => { setKind(k); setErrors({}); }} />)}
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
      {kind === 'achievement' ? (
        <>
          <Text variant="label">الفرد</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{members.map((p) => <Chip key={p.id} label={p.fullName} selected={personId === p.id} onPress={() => setPersonId(p.id)} />)}</View>
          {errors.personId ? <Text variant="caption" color="danger">⚠ {errors.personId}</Text> : null}
          <Text variant="label">القرآن الكريم</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}><Chip label="حافظ للقرآن كاملًا" selected={hafiz} onPress={() => setHafiz(!hafiz)} /></View>
          <Text variant="label">الشهادة الجامعية</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{(Object.keys(EDUCATION) as Level[]).map((l) => <Chip key={l} label={EDUCATION[l]} selected={level === l} onPress={() => setLevel(level === l ? null : l)} />)}</View>
          {level ? <Field label="التخصص" value={major} onChangeText={setMajor} error={errors.major} maxLength={80} placeholder="مثل: طب، هندسة مدنية" /> : null}
          <Field label="سنة التوجيهي (اختياري)" value={tYear} onChangeText={setTYear} error={errors.tawjihiYear} keyboardType="number-pad" maxLength={4} placeholder="2025" style={{ writingDirection: 'ltr' }} />
          {tYear ? <Field label="معدل التوجيهي" value={tAvg} onChangeText={setTAvg} error={errors.tawjihiAvg} keyboardType="decimal-pad" maxLength={5} placeholder="97.4" style={{ writingDirection: 'ltr' }} hint="تظهر في فخر العائلة المعدلات من 90 فأعلى فقط" /> : null}
          {errors._ ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors._}</Text> : null}
        </>
      ) : null}
      {kind === 'link_parent' ? (() => {
        const child = everyone.find((p) => p.id === personId);
        return (
          <>
            <Text variant="label">الفرد</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{everyone.map((p) => <Chip key={p.id} label={p.fullName} selected={personId === p.id} onPress={() => { setPersonId(p.id); setParent(null); }} />)}</View>
            {errors.personId ? <Text variant="caption" color="danger">⚠ {errors.personId}</Text> : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Chip label="الأب" selected={role === 'father'} onPress={() => { setRole('father'); setParent(null); }} />
              <Chip label="الأم" selected={role === 'mother'} onPress={() => { setRole('mother'); setParent(null); }} />
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Chip label="أبحث في السجل" selected={!unregistered} onPress={() => setUnregistered(false)} />
              <Chip label={role === 'father' ? 'غير مسجل في السجل' : 'غير مسجلة في السجل'} selected={unregistered} onPress={() => { setUnregistered(true); setParent(null); }} />
            </View>
            {unregistered ? (
              <>
                <Field ref={nameRef} label={role === 'father' ? 'اسم الأب الرباعي' : 'اسم الأم الرباعي'} value={fullName} onChangeText={setFullName} error={errors.parentName} />
                <Text variant="label">الحالة</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {([['deceased', role === 'father' ? 'متوفى' : 'متوفاة'], ['martyr', role === 'father' ? 'شهيد' : 'شهيدة'], ['alive', 'على قيد الحياة']] as const).map(([v, l]) => <Chip key={v} label={l} selected={pVital === v} onPress={() => setPVital(v)} />)}
                </View>
                {errors.vitalStatus ? <Text variant="caption" color="danger">⚠ {errors.vitalStatus}</Text> : null}
              </>
            ) : parent ? (
              <Card tone="container">
                <Text variant="label">{child ? chainPreview({ name: child.fullName, gender: child.gender }, role, parent) : parent.fullName}</Text>
                <Button variant="text" compact label="اختيار شخص آخر" onPress={() => setParent(null)} />
              </Card>
            ) : (
              <>
                <ParentSearch gender={role === 'father' ? 'm' : 'f'} path="/parent-candidates" q={pq} onChangeQ={setPq} onPick={setParent} excludeId={personId} />
                {errors.parentId ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors.parentId}</Text> : null}
              </>
            )}
          </>
        );
      })() : null}
      {kind === 'link_parent' && errors._ ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors._}</Text> : null}
      {kind !== 'achievement' && kind !== 'link_parent' ? <Field ref={dateRef} label={kind === 'add_newborn' ? 'تاريخ الميلاد' : kind === 'record_death' ? 'تاريخ الوفاة' : 'تاريخ الزواج (اختياري)'} value={date} onChangeText={setDate}
        error={dateErr} placeholder="2026-01-31" keyboardType="numbers-and-punctuation" style={{ writingDirection: 'ltr' }} hint="السنة-الشهر-اليوم" /> : null}
    </Screen>
  );
}
