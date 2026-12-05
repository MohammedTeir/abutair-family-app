import { useRef, useState } from 'react';
import { Image, View } from 'react-native';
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
import { pickImage, uploadImage } from '@/lib/media';
import { space } from '@/theme';

export default function NewAnnouncement() {
  const { me } = useMe(); const qc = useQueryClient(); const online = useOnline();
  const forAllAllowed = me?.role === 'high_committee';
  const [kind, setKind] = useState<keyof typeof ANN>('general');
  const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'branch'>(forAllAllowed ? 'all' : 'branch');
  const [errors, setErrors] = useState<Record<string, string>>({}); const [formError, setFormError] = useState<string>(); const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const titleRef = useRef<InputRef>(null); const bodyRef = useRef<InputRef>(null);
  const submit = async () => {
    const input = { kind, title, body, branchId: audience === 'all' ? null : me?.branchId ?? null };
    const r = announcementSchema.safeParse(input);
    if (!r.success) {
      const e: Record<string, string> = {}; r.error.issues.forEach((i) => { e[String(i.path[0])] ??= i.message; }); setErrors(e);
      if (e.title) titleRef.current?.focus(); else if (e.body) bodyRef.current?.focus(); return;
    }
    setErrors({}); setFormError(undefined); setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/announcements', { body: r.data });
      let note = 'نُشر الإعلان';
      if (image) { try { await uploadImage(`/announcements/${id}/image`, image); } catch (e) { note = `نُشر الإعلان بدون الصورة: ${errorMessage(e)}`; } }
      await qc.invalidateQueries({ queryKey: ['announcements'] }); toast(note); router.back();
    }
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
      {me?.photos ? (
        <View style={{ gap: space.sm }}>
          <Text variant="label">صورة (اختياري)</Text>
          {image ? <Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }} resizeMode="cover" accessibilityLabel="الصورة المختارة" /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button variant="secondary" compact icon="add" label={image ? 'اختيار صورة أخرى' : 'إضافة صورة'} onPress={async () => { const u = await pickImage('announcement'); if (u) setImage(u); }} />
            {image ? <Button variant="text" compact icon="delete" label="بدون صورة" onPress={() => setImage(null)} /> : null}
          </View>
          <Notice icon="shield" text="لا تُنشر صور النساء ولا الأطفال. أي صورة مخالفة تُحذف عند الإبلاغ عنها." />
        </View>
      ) : null}
    </Screen>
  );
}
