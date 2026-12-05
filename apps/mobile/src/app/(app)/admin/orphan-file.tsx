// D49: edit the orphan file. Hidden fields (account number, guardian ID, addresses) are never sent to the phone, so they
// start empty: leaving one empty keeps what is stored, typing replaces it, and "مسح" clears it.
import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orphanFileSchema, type OrphanFileView } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Choice } from '@/components/choice';
import { Notice, SkeletonList } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage, fieldErrors } from '@/lib/api';

type SecretKey = 'account' | 'guardianNationalId' | 'addressCurrent' | 'addressOrigin';

export default function OrphanFileEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['admin', 'orphan-file', id], queryFn: () => api<OrphanFileView>(`/admin/orphans/${id}/file`) });
  if (!q.data) return <Screen>{q.isError ? <Text color="danger">⚠ {errorMessage(q.error)}</Text> : <SkeletonList count={3} />}</Screen>;
  return <Form id={id} f={q.data} />;
}

function Form({ id, f }: { id: string; f: OrphanFileView }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState<'bank' | 'wallet' | null>(f.payMethod);
  const [institution, setInstitution] = useState(f.payInstitution ?? ''); const [holder, setHolder] = useState(f.accountHolder ?? '');
  const [phone, setPhone] = useState(f.guardianPhone ?? ''); const [phone2, setPhone2] = useState(f.guardianPhone2 ?? '');
  const [secret, setSecret] = useState<Record<SecretKey, string>>({ account: '', guardianNationalId: '', addressCurrent: '', addressOrigin: '' });
  const [cleared, setCleared] = useState<Set<SecretKey>>(new Set());
  const [confirmed, setConfirmed] = useState(!f.needsReview);
  const [errors, setErrors] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const stored: Record<SecretKey, boolean> = { account: f.hasAccount, guardianNationalId: f.hasGuardianNationalId, addressCurrent: f.hasAddress, addressOrigin: f.hasAddress };

  const save = async () => {
    const input: Record<string, unknown> = { payMethod: method, payInstitution: institution.trim() || null, accountHolder: holder.trim() || null, guardianPhone: phone.trim() || null, guardianPhone2: phone2.trim() || null };
    for (const k of Object.keys(secret) as SecretKey[]) { if (secret[k].trim()) input[k] = secret[k].trim(); else if (cleared.has(k)) input[k] = null; }
    if (f.needsReview && confirmed) input.needsReview = false;
    const r = orphanFileSchema.safeParse(input);
    if (!r.success) { const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e); return; }
    setBusy(true); setErrors({});
    try { await api(`/admin/orphans/${id}/file`, { method: 'PUT', body: r.data }); await qc.invalidateQueries({ queryKey: ['admin'] }); toast('حُفظ الملف'); router.back(); }
    catch (e) { const fe = fieldErrors(e); if (Object.keys(fe).length) setErrors(fe); else toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(false); }
  };

  const secretField = (k: SecretKey, label: string, opts: { numeric?: boolean; multiline?: boolean } = {}) => (
    <View>
      <Field label={label} value={secret[k]} onChangeText={(v) => setSecret({ ...secret, [k]: v })} error={errors[k]} multiline={opts.multiline}
        keyboardType={opts.numeric ? 'number-pad' : 'default'} style={opts.numeric ? { writingDirection: 'ltr' } : undefined}
        placeholder={stored[k] && !cleared.has(k) ? 'محفوظ. اتركه فارغًا للإبقاء عليه' : undefined} />
      {stored[k] && !secret[k] ? (
        <Button compact variant="text" icon="delete" label={cleared.has(k) ? 'تراجع عن المسح' : 'مسح المحفوظ'} onPress={() => { const n = new Set(cleared); if (n.has(k)) n.delete(k); else n.add(k); setCleared(n); }} />
      ) : null}
    </View>
  );

  return (
    <Screen footer={<Button label="حفظ" onPress={save} busy={busy} testID="orphan-file-save" />}>
      <Notice text="سري: تراه لجنة الأيتام واللجنة العليا فقط. رقم الحساب وهوية الوصي والعناوين تُحفظ مشفّرة، وكل إظهار لها يُسجَّل." />
      <Choice label="طريقة الصرف" value={method} onChange={setMethod} options={[{ value: 'bank', label: 'حساب بنكي' }, { value: 'wallet', label: 'محفظة إلكترونية' }]} />
      <Field label={method === 'wallet' ? 'اسم المحفظة' : 'اسم البنك'} value={institution} onChangeText={setInstitution} error={errors.payInstitution} maxLength={80} />
      {secretField('account', method === 'wallet' ? 'رقم المحفظة' : 'رقم الحساب', { numeric: true })}
      <Field label="اسم صاحب الحساب" value={holder} onChangeText={setHolder} error={errors.accountHolder} />
      <Field label="جوال الوصي" value={phone} onChangeText={setPhone} error={errors.guardianPhone} keyboardType="phone-pad" style={{ writingDirection: 'ltr' }} />
      <Field label="جوال احتياطي" value={phone2} onChangeText={setPhone2} error={errors.guardianPhone2} keyboardType="phone-pad" style={{ writingDirection: 'ltr' }} />
      {secretField('guardianNationalId', 'رقم هوية الوصي (إن لم يكن مسجلًا في السجل)', { numeric: true })}
      {secretField('addressCurrent', 'العنوان الحالي بالتفصيل', { multiline: true })}
      {secretField('addressOrigin', 'العنوان الأصلي قبل الحرب', { multiline: true })}
      {f.needsReview ? <Choice label="بيانات من النظام القديم" value={confirmed ? 'yes' : 'no'} onChange={(v) => setConfirmed(v === 'yes')} options={[{ value: 'yes', label: 'راجعتها وهي صحيحة' }, { value: 'no', label: 'لم أراجعها بعد' }]} /> : null}
    </Screen>
  );
}
