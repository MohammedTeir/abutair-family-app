import { View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import type { AuditRow } from '@abutair/shared';
import { EmptyState, ErrorState, ListRow, SkeletonList } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const ACTION: Record<string, string> = {
  'national_id.read': 'عرض رقم هوية', 'text.update': 'تعديل تاريخ العائلة', 'status.update': 'تحديث حالة السكن والاحتياجات', 'needs.view': 'عرض لوحة الاحتياجات', 'orphan.view': 'فتح ملف يتيم', 'household.view': 'عرض أسرة', 'export': 'تصدير بيانات', 'person.create': 'إضافة فرد', 'person.update': 'تعديل فرد',
  'household.create': 'إضافة أسرة', 'branch.create': 'إضافة فرع', 'marriage.create': 'تسجيل زواج', 'marriage.update': 'تعديل زواج', 'sponsorship.create': 'إضافة كفالة', 'sponsorship.update': 'تعديل كفالة',
  'sponsor.create': 'إضافة كافل', 'orphan.care.update': 'تعديل المعيل', 'join.approve': 'قبول انضمام', 'join.reject': 'رفض انضمام', 'join.auto_reject': 'إغلاق طلب مكرر لنفس الرقم', 'join.request': 'طلب انضمام', 'join.invite': 'انضمام برمز',
  'change.approve': 'قبول طلب تعديل', 'change.reject': 'رفض طلب تعديل', 'change_request.create': 'طلب تعديل', 'user.update': 'تغيير صلاحية/حالة', 'user.signup': 'تسجيل جديد', 'user.deleted': 'حذف حساب',
  'announcement.create': 'نشر إعلان', 'announcement.delete': 'حذف إعلان', 'invite.create': 'إنشاء رمز دعوة', 'report.create': 'بلاغ', 'chat.pin': 'تثبيت رسالة في القناة', 'group.photo.set': 'تغيير صورة مجموعة', 'group.photo.remove': 'إزالة صورة مجموعة', 'chat.unpin': 'إلغاء تثبيت رسالة', 'report.dismiss': 'إغلاق بلاغ', 'report.remove_message': 'حذف رسالة مُبلّغ عنها', 'report.block_user': 'إيقاف حساب بسبب بلاغ',
};
export default function Audit() {
  const { c } = useTheme();
  const q = useInfiniteQuery({ queryKey: ['admin', 'audit'], queryFn: ({ pageParam }) => api<AuditRow[]>(`/admin/audit${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`), initialPageParam: '', getNextPageParam: (l) => (l.length === 100 ? l[l.length - 1].createdAt : undefined) });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {q.isLoading ? <View style={{ padding: space.lg }}><SkeletonList /></View> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <FlashList data={rows} keyExtractor={(r) => r.id} onEndReached={() => q.hasNextPage && q.fetchNextPage()} onRefresh={() => q.refetch()} refreshing={q.isRefetching}
          ListEmptyComponent={<EmptyState icon="audit" title="السجل فارغ" />}
          renderItem={({ item }) => <ListRow title={ACTION[item.action] ?? item.action} subtitle={`${item.actorName} · ${formatDate(item.createdAt)} ${formatTime(item.createdAt)}`} />} />
      )}
    </View>
  );
}
