import { useState } from 'react';
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Notice } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { todayIso } from '@/lib/format';

/** CSV export (high committee only, server-logged). No national ID numbers are ever exported. The file is deleted after sharing. */
export default function Export() {
  const [busy, setBusy] = useState<string>();
  const run = async (kind: 'households' | 'orphans' | 'needs') => {
    setBusy(kind);
    try {
      const csv = await api<string>(`/admin/export?kind=${kind}`, { raw: true });
      if (Platform.OS === 'web') { toast('التصدير متاح على الجوال'); return; }
      const file = new File(Paths.cache, `abutair-${kind}-${todayIso()}.csv`);
      file.create({ overwrite: true }); file.write(csv);
      await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'مشاركة ملف التصدير' });
      file.delete();
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); } finally { setBusy(undefined); }
  };
  return (
    <Screen>
      <Notice icon="audit" text="كل تصدير يُسجّل باسمك في سجل التدقيق. لا تتضمن الملفات أرقام الهويات. شارك الملف مع أعضاء اللجنة فقط." />
      <Text variant="heading">ماذا تريد أن تصدّر؟</Text>
      <Button icon="export" label="الأسر (الفرع، رب الأسرة، عدد الأفراد)" onPress={() => run('households')} busy={busy === 'households'} disabled={!!busy} />
      <Button icon="export" variant="secondary" label="الأيتام (الاسم، العمر، الفرع، الكفالة، المعيل)" onPress={() => run('orphans')} busy={busy === 'orphans'} disabled={!!busy} />
      <Button icon="export" variant="secondary" label="السكن والاحتياجات (الفرع، المحافظة، المنطقة، الاحتياجات)" onPress={() => run('needs')} busy={busy === 'needs'} disabled={!!busy} />
    </Screen>
  );
}
