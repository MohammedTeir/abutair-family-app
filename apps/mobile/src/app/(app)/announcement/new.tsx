import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { announcementSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field, type InputRef } from '@/components/field';
import { Button } from '@/components/button';
import { Chip, Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { ANN } from '@/lib/labels';
import { useMe } from '@/hooks/use-me';
import { useOnline } from '@/lib/net';
import { space } from '@/theme';

export default function NewAnnouncement() {
  const { me } = useMe(); const qc = useQueryClient(); const online = useOnline();
  const forAllAllowed = me?.role === 'high_committee';
  const [kind, setKind] = useState<keyof typeof ANN>('general');
  const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'branch'>(forAllAllowed ? 'all' : 'branch');
  const [errors, setErrors] = useState<Record<string, string>>({}); const [formError, setFormError] = useState<string>(); const [busy, setBusy] = useState(false);
  const titleRef = useRef<InputRef>(null); const bodyRef = useRef<InputRef>(null);
  const submit = async () => {
    const input = { kind, title, body, branchId: audience === 'all' ? null : me?.branchId ?? null };
    const r = announcementSchema.safeParse(input);
    if (!r.success) {
      const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e);
      if (e.title) titleRef.current?.focus(); else if (e.body) bodyRef.current?.focus(); return;
    }
    setErrors({}); setFormError(undefined); setBusy(true);
    try { await api('/announcements', { body: r.data }); await qc.invalidateQueries({ queryKey: ['announcements'] }); toast('نُشر الإعلان'); router.back(); }
    catch (e) { const f = fieldErrors(e); if (Object.keys(f).length) setErrors(f); else setFormError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Screen footer={<>{!online ? <Notice icon="offline" text="النشر يحتاج اتصالًا بالإنترنت." /> : null}{formError ? <Text color="danger" accessibilityRole="alert">⚠ {formError}</Text> : null}<Button label="انشر الإعلان" icon="announce" onPress={submit} busy={busy} disabled={!online} /></>}>
      <Text variant="label">النوع</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(Object.keys(ANN) as (keyof typeof ANN)[]).map((k) => <Chip key={k} label={ANN[k].label} selected={kind === k} onPress={() => setKind(k)} />)}
      </View>
      <Field ref={titleRef} label="العنوان" value={title} onChangeText={setTitle} error={errors.title} maxLength={120} returnKeyType="next" onSubmitEditing={() => bodyRef.current?.focus()} />
      <Field ref={bodyRef} label="التفاصيل (اختياري)" value={body} onChangeText={setBody} error={errors.body} multiline maxLength={4000} />
      <Text variant="label">من يرى الإعلان</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {forAllAllowed ? <Chip label="كل العائلة" selected={audience === 'all'} onPress={() => setAudience('all')} /> : null}
        {me?.branchId ? <Chip label={`فرعي: ${me.branchName ?? ''}`} selected={audience === 'branch'} onPress={() => setAudience('branch')} /> : null}
      </View>
      {errors.branchId ? <Text variant="caption" color="danger">⚠ {errors.branchId}</Text> : null}
    </Screen>
  );
}
