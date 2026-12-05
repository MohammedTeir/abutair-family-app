import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { FamilyFile } from '@abutair/shared';
import { api } from './api';
import { familyFileHtml } from './family-file';

/** D36: fetch (audited server-side), render to PDF on the phone, share, then delete the file. */
export async function printFamilyFile(householdId: string) {
  const file = await api<FamilyFile>(`/admin/households/${householdId}/file`);
  const html = familyFileHtml(file);
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  try { await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'ملف الأسرة', UTI: 'com.adobe.pdf' }); }
  finally { const { File } = await import('expo-file-system'); try { new File(uri).delete(); } catch { /* already gone */ } }
}
