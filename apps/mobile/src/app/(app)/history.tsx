import { useState } from 'react';
import { Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { appTextSchema, canEditAppTexts, type AppText } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useSubmit } from '@/hooks/use-submit';
import { useMe } from '@/hooks/use-me';

/** D26: the family history, written by the admins (rep, orphans committee, high committee). Never filled in by the app. */
export default function History() {
  const { me } = useMe();
  const q = useQuery({ queryKey: ['texts', 'history'], queryFn: () => api<AppText>('/texts/history') });
  const canEdit = !!me && canEditAppTexts({ userId: me.id, role: me.role, branchId: me.branchId, personId: me.personId });
  const [draft, setDraft] = useState<string | null>(null);
  const f = useSubmit(appTextSchema, { path: '/texts/history', method: 'PUT', success: 'حُفظ تاريخ العائلة', invalidate: [['texts']], onDone: () => setDraft(null) });
  const t = q.data;
  if (draft !== null) {
    return (
      <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ body: draft, baseUpdatedAt: t?.updatedAt ?? null })} busy={f.busy} /><Button variant="secondary" label="إلغاء" onPress={() => setDraft(null)} /></>}>
        <Stack.Screen options={{ title: 'تحرير تاريخ العائلة' }} />
        <Notice icon="alert" text="اكتب ما هو موثّق فقط من كبار العائلة والمصادر المعروفة. يظهر النص لكل أفراد العائلة. يحرّره كل المشرفين، ويُحفظ كل إصدار باسم كاتبه." />
        <Field label="تاريخ العائلة" value={draft} onChangeText={setDraft} multiline error={f.errors.body} style={{ minHeight: 320 }} />
      </Screen>
    );
  }
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: 'تاريخ العائلة' }} />
      {q.isLoading ? <SkeletonList count={2} /> : q.isError || !t ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        : !t.body ? (
          <EmptyState icon="history" title="لم يُكتب تاريخ العائلة بعد" body={canEdit ? 'اكتب أصل العائلة وفروعها كما يرويه كبارها. سيظهر لكل الأفراد.' : 'يكتبه مشرفو العائلة بالمعلومات الموثّقة من كبار العائلة.'}
            action={canEdit ? { label: 'كتابة تاريخ العائلة', onPress: () => setDraft('') } : undefined} />
        ) : (
          <>
            <Text selectable style={{ lineHeight: 30 }}>{t.body}</Text>
            {t.updatedAt ? <Text variant="caption" color="muted">آخر تحديث {formatDate(t.updatedAt)}{t.updatedByName ? ` · ${t.updatedByName}` : ''}</Text> : null}
            {canEdit ? <Button variant="secondary" icon="edit" label="تعديل النص" onPress={() => setDraft(t.body)} /> : null}
          </>
        )}
    </Screen>
  );
}
