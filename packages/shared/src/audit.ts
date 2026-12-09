// The audit log in words (D78): every action the server records, and the groups the audit screen filters by.
// A new audit action needs a line here; audit.test.ts in the API checks that none is missing.
export const AUDIT_LABELS: Record<string, string> = {
  // sign-in and accounts
  'user.signup': 'تسجيل حساب جديد', 'user.update': 'تغيير صلاحية أو حالة حساب', 'user.deleted': 'حذف حساب', 'user.stop_access': 'إيقاف دخول حساب',
  'join.request': 'طلب انضمام', 'join.approve': 'قبول طلب انضمام', 'join.reject': 'رفض طلب انضمام', 'join.auto_reject': 'إغلاق طلب انضمام مكرر لنفس الرقم', 'join.invite': 'انضمام برمز دعوة', 'invite.create': 'إنشاء رمز دعوة',
  'device_grant.issue': 'السماح بدخول جهاز جديد', 'device_grant.use': 'دخول بإذن من المندوب أو اللجنة', 'question_login.use': 'دخول بالأسئلة', 'question_login.fail': 'محاولة دخول بالأسئلة فشلت',
  // registry
  'person.create': 'إضافة فرد', 'person.update': 'تعديل بيانات فرد', 'person.gender': 'تصحيح جنس فرد', 'person.link_parent': 'ربط فرد بوالده أو والدته', 'person.unlink_parent': 'إلغاء ربط فرد بوالده أو والدته', 'national_id.read': 'عرض رقم هوية',
  'household.create': 'إضافة أسرة', 'household.view': 'عرض تفاصيل أسرة', 'household.move': 'نقل أسرة إلى فرع آخر', 'household.split': 'فصل أسرة مستقلة', 'household.file': 'طباعة ملف أسرة',
  'marriage.create': 'تسجيل زواج', 'marriage.update': 'تعديل حالة زواج',
  'branch.create': 'إضافة فرع', 'branch.rename': 'تغيير اسم فرع', 'branch.archive': 'أرشفة فرع', 'branch.restore': 'إعادة فرع من الأرشيف',
  'profile.update': 'تعديل بيانات التواصل', 'status.update': 'تحديث السكن والاحتياجات', 'needs.view': 'عرض لوحة الاحتياجات', 'priority.update': 'تعديل أولوية أسرة',
  'health.update': 'تعديل الحالة الصحية', 'health.view': 'عرض الحالة الصحية', 'text.update': 'تعديل تاريخ العائلة',
  'change_request.create': 'طلب تعديل', 'change.approve': 'قبول طلب تعديل', 'change.reject': 'رفض طلب تعديل',
  // orphans
  'orphan.view': 'فتح ملف يتيم', 'orphan.care.update': 'تعديل المعيل', 'orphan.file.view': 'عرض ملف اليتيم', 'orphan.file.update': 'تعديل ملف اليتيم', 'orphan.file.reveal': 'كشف بيانات سرية في ملف يتيم',
  'orphan.photo.set': 'إضافة صورة يتيم', 'orphan.photo.view': 'عرض صورة يتيم', 'orphan.photo.remove': 'إزالة صورة يتيم',
  'sponsor.create': 'إضافة كافل', 'sponsorship.create': 'إضافة كفالة', 'sponsorship.update': 'تعديل كفالة',
  // aid
  'aid_request.create': 'طلب مساعدة', 'aid_request.approved': 'الموافقة على طلب مساعدة', 'aid_request.rejected': 'رفض طلب مساعدة', 'aid_request.done': 'تنفيذ طلب مساعدة',
  'aid_doc.add': 'إرفاق وثيقة بطلب مساعدة', 'aid_doc.remove': 'إزالة وثيقة من طلب مساعدة', 'aid_doc.view': 'عرض وثيقة طلب مساعدة',
  'campaign.create': 'إنشاء حملة توزيع', 'campaign.close': 'إغلاق حملة توزيع', 'campaign.reopen': 'إعادة فتح حملة توزيع', 'campaign.recipients': 'إضافة أسر إلى حملة', 'campaign.recipient.remove': 'إزالة أسرة من حملة',
  'campaign.mark': 'تسجيل استلام في حملة', 'campaign.notify': 'إشعار أسر حملة',
  // announcements, chats, photos, reports
  'announcement.create': 'نشر إعلان', 'announcement.delete': 'حذف إعلان', 'announcement.image': 'إضافة صورة لإعلان', 'announcement.image.remove': 'إزالة صورة إعلان', 'notify.send': 'إرسال إشعار موجّه',
  'chat.pin': 'تثبيت رسالة', 'chat.unpin': 'إلغاء تثبيت رسالة', 'group.photo.set': 'تغيير صورة مجموعة', 'group.photo.remove': 'إزالة صورة مجموعة',
  'photo.set': 'تغيير صورة الحساب', 'photo.remove': 'إزالة صورة', 'photo.memorial.set': 'إضافة صورة في الذاكرة', 'media.remove': 'حذف صورة أو ملف',
  'report.create': 'بلاغ', 'report.dismiss': 'إغلاق بلاغ', 'report.remove_message': 'حذف محتوى مُبلّغ عنه', 'report.block_user': 'إيقاف حساب بسبب بلاغ',
  // exports
  'export': 'تصدير بيانات',
};

/** Groups for the audit screen's filter: each matches the actions that start with one of its prefixes. */
export const AUDIT_GROUPS: { id: string; label: string; prefixes: string[] }[] = [
  { id: 'access', label: 'الدخول والحسابات', prefixes: ['user.', 'join.', 'invite.', 'device_grant.', 'question_login.'] },
  { id: 'registry', label: 'السجل والأسر', prefixes: ['person.', 'household.', 'marriage.', 'branch.', 'profile.', 'status.', 'needs.', 'priority.', 'health.', 'text.', 'change', 'national_id.'] },
  { id: 'orphans', label: 'الأيتام والكفالة', prefixes: ['orphan.', 'sponsor'] },
  { id: 'aid', label: 'المساعدات', prefixes: ['aid_', 'campaign.'] },
  { id: 'social', label: 'الإعلانات والمحادثات', prefixes: ['announcement.', 'notify.', 'chat.', 'group.', 'photo.', 'media.', 'report.'] },
  { id: 'export', label: 'التصدير والطباعة', prefixes: ['export', 'household.file'] },
];

export const auditLabel = (action: string) => AUDIT_LABELS[action] ?? action;
