import type { IconName } from '@/components/icon';
export const ANN: Record<string, { label: string; icon: IconName; color: 'text' | 'accent' | 'primary' | 'warning' }> = {
  death: { label: 'وفاة', icon: 'deceased', color: 'text' },
  wedding: { label: 'فرح', icon: 'wedding', color: 'accent' },
  meeting: { label: 'اجتماع', icon: 'meeting', color: 'primary' },
  alert: { label: 'تنبيه', icon: 'alert', color: 'warning' },
  general: { label: 'إعلان', icon: 'announce', color: 'primary' },
  birth: { label: 'مولود', icon: 'newborn', color: 'accent' },
  engagement: { label: 'خطوبة', icon: 'engagement', color: 'accent' },
  graduation: { label: 'تخرّج وتفوّق', icon: 'graduation', color: 'primary' },
};
export const RELATION: Record<string, string> = { head: 'رب الأسرة', wife: 'زوجة', child: 'ابن/ابنة', other: 'آخر' };
export const FREQ: Record<string, string> = { monthly: 'شهري', quarterly: 'كل 3 أشهر', yearly: 'سنوي', once: 'مرة واحدة' };
export const ORPHAN_KIND: Record<string, string> = { father: 'فاقد الأب', mother: 'فاقد الأم', both: 'فاقد الأبوين' };
export const CHANGE_KIND: Record<string, string> = { add_newborn: 'تسجيل مولود', record_death: 'تسجيل وفاة', marriage: 'تسجيل زواج', divorce: 'تسجيل طلاق', edit_person: 'تعديل بيانات', achievement: 'إضافة إنجاز', link_parent: 'ربط بالوالد' };
export const EDUCATION: Record<string, string> = { diploma: 'دبلوم', bachelor: 'بكالوريوس', master: 'ماجستير', phd: 'دكتوراه' };
/** Joyful kinds get congratulations; death gets condolences. */
export const CONGRATS_KINDS = ['wedding', 'birth', 'engagement', 'graduation'];
export const STATUS: Record<string, string> = { pending: 'قيد المراجعة', approved: 'تمت الموافقة', rejected: 'مرفوض' };
