import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { PRIORITY_RULES, householdAdminSchema, type HouseholdProfile } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Field } from '@/components/field';
import { Button } from '@/components/button';
import { Card, Chip, Notice, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSubmit } from '@/hooks/use-submit';
import { PRIORITY_LABELS } from '@/screens/profile-card';
import { space } from '@/theme';

export default function PriorityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['profile', id], queryFn: () => api<HouseholdProfile>(`/households/${id}/profile`) });
  if (q.isLoading) return <Screen><SkeletonList count={2} /></Screen>;
  if (q.isError || !q.data?.admin) return <Screen><Text color="danger">⚠ {q.isError ? errorMessage(q.error) : 'للمشرفين فقط'}</Text></Screen>;
  return <PriorityForm id={id} a={q.data.admin} />;
}

/** D31: the app suggests from a written rule; the rep decides. */
function PriorityForm({ id, a }: { id: string; a: NonNullable<HouseholdProfile['admin']> }) {
  const [priority, setPriority] = useState<number | null>(a.priority); const [notes, setNotes] = useState(a.adminNotes ?? '');
  const [rules, setRules] = useState(false);
  const f = useSubmit(householdAdminSchema, { path: `/admin/households/${id}/priority`, method: 'PUT', success: 'حُفظت الأولوية', invalidate: [['profile'], ['admin']] });
  return (
    <Screen footer={<>{f.formError ? <Text color="danger" accessibilityRole="alert">⚠ {f.formError}</Text> : null}<Button label="حفظ" onPress={() => f.submit({ priority, adminNotes: notes.trim() || null })} busy={f.busy} /></>}>
      <Card tone="container" style={{ gap: space.xs }}>
        <Text variant="heading">المقترحة: {PRIORITY_LABELS[a.suggested.priority]}</Text>
        <Text variant="caption">{a.suggested.reasons.length ? `بسبب: ${a.suggested.reasons.join('، ')}` : 'لا توجد عوامل مسجلة لهذه الأسرة.'}</Text>
        <Button variant="text" label={rules ? 'إخفاء طريقة الحساب' : 'كيف تُحسب؟'} onPress={() => setRules(!rules)} />
        {rules ? PRIORITY_RULES.map((r) => <Text key={r} variant="caption">• {r}</Text>) : null}
        <Button variant="secondary" compact label="اعتماد المقترحة" onPress={() => setPriority(a.suggested.priority)} />
      </Card>
      <View style={{ gap: space.xs }} accessibilityRole="radiogroup" accessibilityLabel="الأولوية">
        <Text variant="label">الأولوية المعتمدة</Text>
        <View style={{ gap: space.sm }}>
          {[1, 2, 3, 4, 5].map((n) => <Chip key={n} label={PRIORITY_LABELS[n]} selected={priority === n} onPress={() => setPriority(n)} />)}
          <Chip label="بلا أولوية" selected={priority === null} onPress={() => setPriority(null)} />
        </View>
        {f.errors.priority ? <Text variant="caption" color="danger">⚠ {f.errors.priority}</Text> : null}
      </View>
      <Field label="ملاحظات إدارية (اختياري)" value={notes} onChangeText={setNotes} error={f.errors.adminNotes} multiline maxLength={1000} hint="للمشرفين فقط. لا تظهر للأسرة." />
      <Notice icon="audit" text="كل تغيير في الأولوية يُسجَّل في سجل التدقيق." />
    </Screen>
  );
}
