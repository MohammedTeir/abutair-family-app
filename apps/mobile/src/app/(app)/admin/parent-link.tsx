// D48: link a person to a father or mother already in the registry, or add a parent who is missing (a grandfather from
// before the app) with only a name and vital status. Every choice is confirmed with the lineage it creates.
import { useState } from 'react';
import { Alert } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ancestorCreateSchema, type ParentCandidate } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Card, Notice, SectionTitle } from '@/components/ui';
import { ParentSearch, chainPreview } from '@/components/parent-search';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

type Vital = 'alive' | 'deceased' | 'martyr';

const confirm = (title: string, message: string, ok: string) => new Promise<boolean>((resolve) =>
  Alert.alert(title, message, [{ text: 'إلغاء', style: 'cancel', onPress: () => resolve(false) }, { text: ok, onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) }));

export default function ParentLink() {
  const { id, role, name, gender, fam } = useLocalSearchParams<{ id: string; role: 'father' | 'mother'; name: string; gender: 'm' | 'f'; fam?: string }>();
  const qc = useQueryClient();
  const child = { name: name ?? '', gender: gender === 'f' ? 'f' : 'm' } as const;
  const isFather = role !== 'mother';
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState(''); const [vital, setVital] = useState<Vital | null>(null);
  const [fromFamily, setFromFamily] = useState<'yes' | 'no' | null>(isFather ? (fam === '0' ? 'no' : 'yes') : null);
  const [errors, setErrors] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);

  const done = async (msg: string) => { await qc.invalidateQueries(); toast(msg); router.back(); };

  const pick = async (p: ParentCandidate) => {
    if (!(await confirm(isFather ? 'ربط بالأب' : 'ربط بالأم', chainPreview(child, isFather ? 'father' : 'mother', p), 'اربط'))) return;
    setBusy(true);
    try { await api(`/admin/persons/${id}/parents`, { method: 'PUT', body: { role: isFather ? 'father' : 'mother', parentId: p.id } }); await done('تم الربط'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };

  const add = async () => {
    const r = ancestorCreateSchema.safeParse({ role: isFather ? 'father' : 'mother', fullName: newName, vitalStatus: vital ?? undefined, isFamilyMember: fromFamily === null ? undefined : fromFamily === 'yes' });
    if (!r.success) {
      const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.path[0] === 'isFamilyMember' ? 'اختر أحد الخيارين' : i.message; }); setErrors(e); return;
    }
    setErrors({});
    if (!(await confirm('إضافة وربط', `${chainPreview(child, r.data.role, { fullName: r.data.fullName, fatherName: null, grandfatherName: null })}\n\nسيُضاف إلى السجل دون أسرة، ويتبع فرع ${child.gender === 'm' ? 'الابن' : 'البنت'}.`, 'أضف واربط'))) return;
    setBusy(true);
    try { await api(`/admin/persons/${id}/parents/new`, { body: r.data }); await done('أُضيف وتم الربط'); }
    catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: isFather ? 'ربط بالأب' : 'ربط بالأم' }} />
      <Text variant="heading">{isFather ? `من هو والد ${child.name}؟` : `من هي والدة ${child.name}؟`}</Text>
      <Notice icon="tree" text="ابحث أولًا: قد يكون مسجلًا في فرع آخر. تأكد من اسم الأب والجد والفرع قبل الاختيار، فكثير من الأسماء متشابهة." />
      <ParentSearch gender={isFather ? 'm' : 'f'} path="/admin/parent-search" q={q} onChangeQ={setQ} onPick={pick} excludeId={id} />
      {q.trim().length >= 2 && !adding ? (
        <Button variant="secondary" icon="add" label={isFather ? 'الأب غير مسجل؟ أضفه' : 'الأم غير مسجلة؟ أضفها'} onPress={() => { setNewName(q.trim()); setAdding(true); }} testID="parent-add-new" />
      ) : null}
      {adding ? (
        <Card>
          <SectionTitle>{isFather ? 'إضافة أب غير مسجل' : 'إضافة أم غير مسجلة'}</SectionTitle>
          <Text variant="caption" color="muted">يكفي الاسم والحالة. يمكن إكمال بقية البيانات لاحقًا من صفحته، وربطه بأبيه بالطريقة نفسها.</Text>
          <Field label="الاسم الرباعي كما يعرفه أهل العائلة" value={newName} onChangeText={setNewName} error={errors.fullName} />
          <Choice<Vital> label="الحالة" value={vital} onChange={setVital} error={errors.vitalStatus}
            options={isFather ? [{ value: 'deceased', label: 'متوفى' }, { value: 'martyr', label: 'شهيد' }, { value: 'alive', label: 'على قيد الحياة' }] : [{ value: 'deceased', label: 'متوفاة' }, { value: 'martyr', label: 'شهيدة' }, { value: 'alive', label: 'على قيد الحياة' }]} />
          {!isFather ? (
            <Choice<'yes' | 'no'> label="هل هي من العائلة؟" value={fromFamily} onChange={setFromFamily} error={errors.isFamilyMember}
              options={[{ value: 'yes', label: 'من العائلة' }, { value: 'no', label: 'من خارج العائلة' }]} />
          ) : null}
          <Button label="أضف واربط" onPress={add} busy={busy} testID="parent-add-save" />
          <Button variant="text" label="إلغاء" onPress={() => setAdding(false)} />
        </Card>
      ) : null}
    </Screen>
  );
}
