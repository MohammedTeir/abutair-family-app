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
  const [fullName, setFullName] = useState('');
  const [branchId, setBranchId] = useState<string>();
  const [target, setTarget] = useState<string>(); // D55: the real branch to join when the name was found under the holding branch
  const [search, setSearch] = useState('');
  const [personId, setPersonId] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<InputRef>(null);
  const branches = useQuery({ queryKey: ['join-branches'], queryFn: () => api<{ id: string; name: string; isHolding: number }[]>('/join/branches') });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Registry questions for the chosen person (DESIGN D41): optional, and the app never says whether an answer was right.
  const questions = useQuery({ queryKey: ['join-questions', personId], queryFn: () => api<{ questions: { key: string; label: string }[] }>(`/join/questions?personId=${encodeURIComponent(personId!)}`), enabled: !!personId });
  const searching = !!branchId && search.trim().length >= 2;
  const holding = !!branches.data?.find((b) => b.id === branchId)?.isHolding;
  const joinBranch = holding ? target : branchId;
  const candidates = useQuery({ queryKey: ['join-candidates', branchId, search], queryFn: () => api<{ id: string; fullName: string }[]>(`/join/candidates?branchId=${branchId}&q=${encodeURIComponent(search)}`), enabled: searching });

  // D54: no invite codes. Branch, then "this is me" on a registry name (that name is used), or type the name if it is not found.
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!branchId) e.branchId = 'اختر فرعك';
    else if (!joinBranch) e.target = 'اختر الفرع الذي تريد الانضمام إليه';
    else if (!personId && fullName.trim().length < 2) e.fullName = 'اختر اسمك من القائمة، أو اكتب اسمك الرباعي';
    setErrors(e); setFormError(undefined);
    if (e.fullName) return nameRef.current?.focus();
    if (e.branchId || e.target) return;
    setBusy(true);
    try {
      await api('/join', { body: personId ? { branchId: joinBranch, personId, ...(Object.values(answers).some((v) => v.trim()) ? { answers } : {}) } : { branchId: joinBranch, fullName } });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (err) { const f = fieldErrors(err); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <Screen footer={<>{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="أرسل طلب الانضمام" onPress={submit} busy={busy} testID="join-submit" /></>}>
      {me?.joinStatus === 'rejected' ? <Notice icon="alert" text="لم تتم الموافقة على طلبك السابق. تأكد من الاسم والفرع، أو تواصل مع مندوب فرعك." /> : null}
      <Text color="muted">التطبيق خاص بأبناء عائلة أبو طير. اختر فرعك، ثم ابحث عن اسمك في سجل العائلة واضغط عليه. يتصل بك مندوب الفرع ليوافق.</Text>
      <View style={{ gap: space.sm }}>
        <Text variant="label">الفرع</Text>
        {branches.isLoading ? <SkeletonList count={1} /> : branches.isError ? <ErrorState message={errorMessage(branches.error)} onRetry={() => branches.refetch()} /> : branches.data!.length === 0 ? (
          <Notice icon="alert" text="لم تُضف أي فروع بعد. تواصل مع اللجنة." />
        ) : (
          <View style={{ marginHorizontal: -space.lg }}><ChipRow>{branches.data!.map((b) => <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => { setBranchId(b.id); setTarget(undefined); setPersonId(undefined); setAnswers({}); }} />)}</ChipRow></View>
        )}
        {errors.branchId ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors.branchId}</Text> : null}
      </View>
      {branchId ? (
        <View style={{ gap: space.sm }}>
          <Field label="ابحث عن اسمك في سجل الفرع" value={search} onChangeText={(v) => { setSearch(v); setPersonId(undefined); setAnswers({}); }} error={errors.personId} hint="اكتب اسمك الأول واسم أبيك" autoCorrect={false} testID="join-search" />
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
          {searching && candidates.data && candidates.data.length === 0 ? <Text variant="caption" color="muted">لا توجد نتائج. جرّب اسمك الأول فقط، أو اكتب اسمك بالأسفل وسيربطك المندوب بأسرتك.</Text> : null}
          {holding ? (
            <View style={{ gap: space.sm }}>
              <Text variant="label">الفرع الذي تريد الانضمام إليه</Text>
              <Text variant="caption" color="muted">أسرتك مسجلة بلا فرع. اختر فرعك، وتنتقل أسرتك إليه عندما يوافق مندوبه.</Text>
              <View style={{ marginHorizontal: -space.lg }}><ChipRow>{branches.data!.filter((b) => !b.isHolding).map((b) => <Chip key={b.id} label={b.name} selected={target === b.id} onPress={() => setTarget(b.id)} />)}</ChipRow></View>
              {errors.target ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {errors.target}</Text> : null}
            </View>
          ) : null}
          {!personId ? (
            <Field ref={nameRef} label="لم تجد اسمك؟ اكتب اسمك الرباعي" value={fullName} onChangeText={setFullName} error={errors.fullName} textContentType="name" autoComplete="name" testID="join-name" />
          ) : null}
        </View>
      ) : null}
      <Button variant="text" label="تسجيل الخروج" icon="logout" onPress={() => signOutEverywhere()} />
    </Screen>
  );
}
