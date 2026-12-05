import { useRef, useState } from 'react';
import { View, Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Chip, ChipRow, Notice, SkeletonList, ErrorState, Card } from '@/components/ui';
import { Icon } from '@/components/icon';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { queryClient } from '@/lib/query';
import { useTheme } from '@/hooks/use-theme';
import { signOutEverywhere } from '@/lib/signout';
import { useMe } from '@/hooks/use-me';
import { space, MIN_TOUCH } from '@/theme';

export default function Join() {
  const { c } = useTheme(); const { me } = useMe();
  const [mode, setMode] = useState<'code' | 'branch'>('code');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [branchId, setBranchId] = useState<string>();
  const [search, setSearch] = useState('');
  const [personId, setPersonId] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<InputRef>(null); const codeRef = useRef<InputRef>(null);
  const branches = useQuery({ queryKey: ['join-branches'], queryFn: () => api<{ id: string; name: string }[]>('/join/branches') });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Registry questions for the chosen person (DESIGN D41): optional, and the app never says whether an answer was right.
  const questions = useQuery({ queryKey: ['join-questions', personId], queryFn: () => api<{ questions: { key: string; label: string }[] }>(`/join/questions?personId=${encodeURIComponent(personId!)}`), enabled: mode === 'branch' && !!personId });
  const candidates = useQuery({ queryKey: ['join-candidates', branchId, search], queryFn: () => api<{ id: string; fullName: string }[]>(`/join/candidates?branchId=${branchId}&q=${encodeURIComponent(search)}`), enabled: mode === 'branch' && !!branchId && search.trim().length >= 2 });

  const submit = async () => {
    const e: Record<string, string> = {};
    if (fullName.trim().length < 2) e.fullName = 'اكتب اسمك الرباعي';
    if (mode === 'code' && inviteCode.trim().length < 4) e.inviteCode = 'أدخل رمز الدعوة من مندوب الفرع';
    if (mode === 'branch' && !branchId) e.branchId = 'اختر فرعك';
    setErrors(e); setFormError(undefined);
    if (e.fullName) return nameRef.current?.focus();
    if (e.inviteCode) return codeRef.current?.focus();
    if (e.branchId) return;
    setBusy(true);
    try {
      await api('/join', { body: mode === 'code' ? { fullName, inviteCode: inviteCode.trim().toUpperCase() } : { fullName, branchId, personId, ...(personId && Object.values(answers).some((v) => v.trim()) ? { answers } : {}) } });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (err) { const f = fieldErrors(err); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="أرسل طلب الانضمام" onPress={submit} busy={busy} testID="join-submit" /></>}>
      {me?.joinStatus === 'rejected' ? <Notice icon="alert" text="لم تتم الموافقة على طلبك السابق. تأكد من الاسم والفرع، أو تواصل مع مندوب فرعك." /> : null}
      <Text color="muted">التطبيق خاص بأبناء عائلة أبو طير. اكتب اسمك، ثم أدخل رمز الدعوة أو اختر فرعك ليوافق عليك المندوب.</Text>
      <Field ref={nameRef} label="الاسم الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} textContentType="name" autoComplete="name" testID="join-name" />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Chip label="معي رمز دعوة" selected={mode === 'code'} onPress={() => setMode('code')} />
        <Chip label="اختيار الفرع" selected={mode === 'branch'} onPress={() => setMode('branch')} />
      </View>
      {mode === 'code' ? (
        <Field ref={codeRef} label="رمز الدعوة" value={inviteCode} onChangeText={setInviteCode} error={errors.inviteCode} autoCapitalize="characters" autoCorrect={false} hint="يعطيك إياه مندوب الفرع" style={{ writingDirection: 'ltr', letterSpacing: 2 }} />
      ) : (
        <View style={{ gap: space.sm }}>
          <Text variant="label">الفرع</Text>
          {branches.isLoading ? <SkeletonList count={1} /> : branches.isError ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} /> : branches.data!.length === 0 ? (
            <Notice icon="alert" text="لم تُضف أي فروع بعد. تواصل مع اللجنة أو استخدم رمز دعوة." />
          ) : (
            <View style={{ marginHorizontal: -space.lg }}><ChipRow>{branches.data!.map((b) => <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => { setBranchId(b.id); setPersonId(undefined); setAnswers({}); }} />)}</ChipRow></View>
          )}
          {errors.branchId ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors.branchId}</Text> : null}
          {branchId ? (
            <>
              <Field label="ابحث عن اسمك في سجل الفرع (اختياري)" value={search} onChangeText={setSearch} hint="يساعد المندوب على ربط حسابك بأسرتك" />
              {candidates.data?.map((p) => (
                <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: personId === p.id }} onPress={() => { setPersonId(personId === p.id ? undefined : p.id); setAnswers({}); }}>
                  <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH, borderColor: personId === p.id ? c.primary : c.hairline, borderWidth: personId === p.id ? 2 : 1 }}>
                    <Icon name={personId === p.id ? 'approve' : 'household'} color={personId === p.id ? c.primary : c.muted} />
                    <Text style={{ flex: 1 }}>{p.fullName}</Text>
                    {personId === p.id ? <Text variant="caption" color="primary">هذا أنا</Text> : null}
                  </Card>
                </Pressable>
              ))}
              {personId && questions.data?.questions.length ? (
                <View style={{ gap: space.sm }}>
                  <Text variant="label">أسئلة للتأكد منك (اختيارية)</Text>
                  <Text variant="caption" color="muted">تساعد المندوب على التأكد أنك صاحب الاسم. لن يظهر لك هل إجابتك صحيحة، والقرار للمندوب بعد أن يتصل بك.</Text>
                  {questions.data.questions.map((q) => (
                    <Field key={q.key} label={q.label} value={answers[q.key] ?? ''} onChangeText={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))}
                      keyboardType={q.key === 'birthYear' || q.key === 'childrenCount' ? 'number-pad' : 'default'} maxLength={40} autoCorrect={false} testID={`kba-${q.key}`} />
                  ))}
                </View>
              ) : null}
              {candidates.data && candidates.data.length === 0 ? <Text variant="caption" color="muted">لا توجد نتائج. لا بأس، سيربطك المندوب بأسرتك.</Text> : null}
            </>
          ) : null}
        </View>
      )}
      <Button variant="text" label="تسجيل الخروج" icon="logout" onPress={() => signOutEverywhere()} />
    </Screen>
  );
}
