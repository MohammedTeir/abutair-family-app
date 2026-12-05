import { useState } from 'react';
import { Platform, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { EXPORT_COLUMNS, EXPORT_COLUMN_LABELS, type ExportColumn } from '@abutair/shared';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Chip, Notice, SectionTitle } from '@/components/ui';
import { toast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { todayIso } from '@/lib/format';
import { space } from '@/theme';

const DEFAULT: ExportColumn[] = ['branch', 'head', 'members', 'phone', 'governorate', 'living', 'needs', 'priority'];
/** CSV export (high committee only, server-logged). Opens in Excel with Arabic intact. No national ID numbers are ever exported. The file is deleted after sharing. */
export default function Export() {
  const [busy, setBusy] = useState<string>(); const [cols, setCols] = useState<ExportColumn[]>(DEFAULT);
  const toggle = (k: ExportColumn) => setCols((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));
  const run = async (kind: 'households' | 'orphans' | 'needs') => {
    setBusy(kind);
    try {
      const ordered = EXPORT_COLUMNS.filter((k) => cols.includes(k));
      const csv = await api<string>(`/admin/export?kind=${kind}${kind === 'households' ? `&cols=${ordered.join(',')}` : ''}`, { raw: true });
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
      <SectionTitle>الأسر: اختر الأعمدة</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel="أعمدة ملف الأسر">
        {EXPORT_COLUMNS.map((k) => <Chip key={k} label={EXPORT_COLUMN_LABELS[k]} selected={cols.includes(k)} onPress={() => toggle(k)} />)}
      </View>
      {cols.some((k) => k === 'phone' || k === 'phone2' || k === 'healthCases' || k === 'notes') ? <Text variant="caption" color="danger">الملف يحتوي أرقام هواتف أو بيانات حساسة. احذفه بعد الاستعمال.</Text> : null}
      <Button icon="export" label={`تصدير الأسر (${cols.length} عمود)`} onPress={() => run('households')} busy={busy === 'households'} disabled={!!busy || !cols.length} />
      <SectionTitle>ملفات أخرى</SectionTitle>
      <Button icon="export" variant="secondary" label="الأيتام (الاسم، العمر، الفرع، الكفالة، المعيل)" onPress={() => run('orphans')} busy={busy === 'orphans'} disabled={!!busy} />
      <Button icon="export" variant="secondary" label="السكن والاحتياجات (الفرع، المحافظة، المنطقة، الاحتياجات)" onPress={() => run('needs')} busy={busy === 'needs'} disabled={!!busy} />
      <Text variant="caption" color="muted">تقرير كل حملة توزيع يُصدَّر من صفحة الحملة. الملف بصيغة CSV ويفتحه Excel مباشرة.</Text>
    </Screen>
  );
}
