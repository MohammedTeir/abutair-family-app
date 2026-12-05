import { useState } from 'react';
import { Share, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { Branch } from '@abutair/shared';
import { inviteSchema } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Card, Notice } from '@/components/ui';
import { Choice } from '@/components/choice';
import { useSubmit } from '@/hooks/use-submit';
import { api } from '@/lib/api';
import { useMe } from '@/hooks/use-me';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';

export default function Invite() {
  const { me } = useMe();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const [branchId, setBranchId] = useState<string | undefined>(me?.role === 'branch_rep' ? me.branchId ?? undefined : undefined);
  const [result, setResult] = useState<{ code: string; expiresAt: string; maxUses: number }>();
  const f = useSubmit(inviteSchema, { path: '/admin/invite-codes', success: 'أُنشئ الرمز', onDone: setResult, invalidate: [] });
  const options = (branches.data ?? []).filter((b) => !b.isHolding).filter((b) => me?.role === 'high_committee' || b.id === me?.branchId).map((b) => ({ value: b.id, label: b.name }));
  return (
    <Screen footer={!result ? <>{f.formError ? <Text color="danger">⚠ {f.formError}</Text> : null}<Button label="أنشئ رمز دعوة" onPress={() => f.submit({ branchId, maxUses: 20, days: 14 })} busy={f.busy} /></> : undefined}>
      <Notice icon="lock" text="من يدخل بالرمز ينضم إلى الفرع مباشرة كعضو. شارك الرمز مع أبناء الفرع فقط. صالح 14 يومًا ولـ 20 شخصًا." />
      {!result ? <Choice label="الفرع" value={branchId} options={options} onChange={setBranchId} error={f.errors.branchId} /> : (
        <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
          <Text variant="caption" color="muted">رمز الدعوة</Text>
          <Text variant="display" style={{ letterSpacing: 4, writingDirection: 'ltr' }} selectable>{result.code}</Text>
          <Text variant="caption" color="muted">ينتهي في {formatDate(result.expiresAt)} · {result.maxUses} استخدامًا</Text>
          <Text variant="caption" color="warning">لن يظهر الرمز مرة أخرى. انسخه أو شاركه الآن.</Text>
          <View style={{ alignSelf: 'stretch' }}><Button icon="export" label="مشاركة الرمز" onPress={() => Share.share({ message: `رمز الانضمام إلى تطبيق عائلة أبو طير: ${result.code}` })} /></View>
        </Card>
      )}
    </Screen>
  );
}
