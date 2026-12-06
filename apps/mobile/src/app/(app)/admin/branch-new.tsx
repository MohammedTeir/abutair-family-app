// A new branch, or (D77) a new name for one: opened from the branch screen's options with its id and current name.
import { useRef, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { branchSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useSubmit } from '@/hooks/use-submit';
import { api, ApiError, errorMessage } from '@/lib/api';

export default function NewBranch() {
  const { id, name: current } = useLocalSearchParams<{ id?: string; name?: string }>();
  const [name, setName] = useState(current ?? ''); const ref = useRef<InputRef>(null);
  const f = useSubmit(branchSchema, { path: '/admin/branches', success: 'أُضيف الفرع', invalidate: [['branches'], ['admin']], onInvalid: () => ref.current?.focus() });
  const qc = useQueryClient(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string>();
  const rename = async () => {
    const p = branchSchema.safeParse({ name }); if (!p.success) { setErr(p.error.issues[0]?.message); ref.current?.focus(); return; }
    setBusy(true);
    try { await api(`/admin/branches/${id}`, { method: 'PATCH', body: p.data }); await qc.invalidateQueries(); toast('تغيّر اسم الفرع'); router.back(); }
    catch (e) { if (e instanceof ApiError && e.fields?.name) setErr(e.fields.name); else toast(errorMessage(e), { tone: 'error' }); }
    finally { setBusy(false); }
  };
  if (id) return (
    <Screen footer={<Button label="حفظ الاسم" onPress={rename} busy={busy} />}>
      <Stack.Screen options={{ title: 'تغيير اسم الفرع' }} />
      <Field ref={ref} label="اسم الفرع" value={name} onChangeText={(t) => { setName(t); setErr(undefined); }} error={err} autoFocus />
      <Text variant="caption" color="muted">يظهر الاسم الجديد في كل مكان، ومنه الإعلانات والحملات القديمة.</Text>
    </Screen>
  );
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ الفرع" onPress={() => f.submit({ name })} busy={f.busy} /></>}>
      <Field ref={ref} label="اسم الفرع" value={name} onChangeText={setName} error={f.errors.name} autoFocus />
    </Screen>
  );
}
