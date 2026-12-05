import { Redirect, Stack } from 'expo-router';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { stackOptions } from '@/components/header';
export default function AdminLayout() {
  const { c } = useTheme(); const { me, isAdmin } = useMe();
  // The admin tab is hidden from members; this also turns away a direct link. The server refuses their requests anyway.
  if (me && !isAdmin) return <Redirect href="/" />;
  return <Stack screenOptions={stackOptions(c, true)}>
    <Stack.Screen name="orphans" options={{ title: 'الأيتام' }} />
    <Stack.Screen name="orphan/[id]" options={{ title: 'ملف اليتيم' }} />
    <Stack.Screen name="care" options={{ title: 'المعيل', presentation: 'modal' }} />
    <Stack.Screen name="sponsorship-new" options={{ title: 'كفالة جديدة', presentation: 'modal' }} />
    <Stack.Screen name="sponsors" options={{ title: 'الكافلون' }} />
    <Stack.Screen name="sponsor-new" options={{ title: 'كافل جديد', presentation: 'modal' }} />
    <Stack.Screen name="requests" options={{ title: 'الطلبات' }} />
    <Stack.Screen name="parent-link" options={{ title: 'ربط بالوالد' }} />
    <Stack.Screen name="orphan-file" options={{ title: 'الصرف والوصي والعنوان', presentation: 'modal' }} />
    <Stack.Screen name="late-husband" options={{ title: 'إضافة الزوج المتوفى' }} />
    <Stack.Screen name="own-household" options={{ title: 'أسرة مستقلة' }} />
    <Stack.Screen name="household-move" options={{ title: 'نقل الأسرة إلى فرع', presentation: 'modal' }} />
    <Stack.Screen name="users" options={{ title: 'المستخدمون والصلاحيات' }} />
    <Stack.Screen name="invite" options={{ title: 'رمز دعوة', presentation: 'modal' }} />
    <Stack.Screen name="device-grant" options={{ title: 'السماح بجهاز جديد' }} />
    <Stack.Screen name="branch-new" options={{ title: 'فرع جديد', presentation: 'modal' }} />
    <Stack.Screen name="household-new" options={{ title: 'أسرة جديدة', presentation: 'modal' }} />
    <Stack.Screen name="person-new" options={{ title: 'إضافة فرد', presentation: 'modal' }} />
    <Stack.Screen name="person-edit" options={{ title: 'تعديل البيانات', presentation: 'modal' }} />
    <Stack.Screen name="reports" options={{ title: 'البلاغات' }} />
    <Stack.Screen name="audit" options={{ title: 'سجل التدقيق' }} />
    <Stack.Screen name="export" options={{ title: 'تصدير البيانات' }} />
    <Stack.Screen name="needs" options={{ title: 'السكن والاحتياجات' }} />
    <Stack.Screen name="priority" options={{ title: 'الأولوية', presentation: 'modal' }} />
    <Stack.Screen name="health" options={{ title: 'الحالة الصحية', presentation: 'modal' }} />
    <Stack.Screen name="aid-requests" options={{ title: 'طلبات المساعدة' }} />
    <Stack.Screen name="aid-request" options={{ title: 'طلب مساعدة' }} />
    <Stack.Screen name="campaigns" options={{ title: 'توزيع المساعدات' }} />
    <Stack.Screen name="campaign-new" options={{ title: 'حملة جديدة', presentation: 'modal' }} />
    <Stack.Screen name="campaign/[id]" options={{ title: 'الحملة' }} />
    <Stack.Screen name="campaign-recipients" options={{ title: 'إضافة أسر', presentation: 'modal' }} />
    <Stack.Screen name="notify" options={{ title: 'إشعار موجّه', presentation: 'modal' }} />
    <Stack.Screen name="completeness" options={{ title: 'اكتمال البيانات' }} />
  </Stack>;
}
