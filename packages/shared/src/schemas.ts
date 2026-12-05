import { z } from 'zod';
import { ROLES } from './roles';

const id = z.string().min(1).max(64);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح');
const name = z.string().trim().min(2, 'الاسم قصير جدًا').max(120, 'الاسم طويل جدًا');

export const phoneSchema = z.string().trim().min(8, 'رقم الجوال غير صالح').max(20, 'رقم الجوال غير صالح');
export const otpStartSchema = z.object({ phone: phoneSchema });
export const otpVerifySchema = z.object({ phone: phoneSchema, code: z.string().regex(/^\d{4,8}$/, 'الرمز أرقام فقط') });
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

export const joinSchema = z.object({
  fullName: name,
  inviteCode: z.string().trim().min(4).max(32).optional(),
  branchId: id.optional(),
  personId: id.optional(),
}).refine((v) => v.inviteCode || v.branchId, { message: 'أدخل رمز الدعوة أو اختر الفرع', path: ['branchId'] });

export const ANNOUNCEMENT_KINDS = ['death', 'wedding', 'meeting', 'alert', 'general', 'birth', 'engagement', 'graduation'] as const;
export const announcementSchema = z.object({
  kind: z.enum(ANNOUNCEMENT_KINDS),
  title: z.string().trim().min(3, 'العنوان قصير جدًا').max(120, 'العنوان طويل جدًا'),
  body: z.string().trim().max(4000, 'النص طويل جدًا').default(''),
  branchId: id.nullable().default(null),
});
export const reactSchema = z.object({ kind: z.enum(['condolence', 'congrats', 'seen']) });

export const conversationCreateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('direct'), userId: id }),
  z.object({ kind: z.literal('group'), title: z.string().trim().min(2).max(60), memberIds: z.array(id).min(1).max(500) }),
]);
export const messageSchema = z.object({ body: z.string().trim().min(1, 'الرسالة فارغة').max(4000), clientId: z.string().min(8).max(64) });
export const reportSchema = z.object({ messageId: id.optional(), userId: id.optional(), reason: z.string().trim().min(3).max(500) })
  .refine((v) => v.messageId || v.userId, { message: 'حدد الرسالة أو الشخص' });
export const reportDecideSchema = z.object({ action: z.enum(['dismiss', 'remove_message', 'block_user']) });
export const blockSchema = z.object({ userId: id });
export const pushTokenSchema = z.object({ token: z.string().min(10).max(300), platform: z.enum(['ios', 'android']) });


export const EDUCATION_LEVELS = ['diploma', 'bachelor', 'master', 'phd'] as const;
/** Achievements a person holds. tawjihiAvg is the exam average, e.g. 97.4. */
export const achievementSchema = z.object({
  educationLevel: z.enum(EDUCATION_LEVELS).nullable().optional(),
  major: z.string().trim().max(80, 'التخصص طويل جدًا').nullable().optional(),
  quranHafiz: z.boolean().optional(),
  tawjihiYear: z.number().int().min(1960, 'سنة غير صالحة').max(2100, 'سنة غير صالحة').nullable().optional(),
  tawjihiAvg: z.number().min(50, 'المعدل بين 50 و100').max(100, 'المعدل بين 50 و100').nullable().optional(),
});

export const VITAL = ['alive', 'deceased', 'martyr'] as const;
export const personCreateSchema = z.object({
  fullName: name,
  gender: z.enum(['m', 'f']),
  birthDate: isoDate.nullable().default(null),
  fatherId: id.nullable().default(null),
  motherId: id.nullable().default(null),
  isFamilyMember: z.boolean().default(true),
  vitalStatus: z.enum(VITAL).default('alive'),
  deathDate: isoDate.nullable().default(null),
  nationalId: z.string().regex(/^\d{9}$/, 'رقم الهوية ٩ أرقام').nullable().optional(),
  notes: z.string().max(1000).nullable().default(null),
  householdId: id.optional(),
  houseId: id.nullable().optional(),
  relation: z.enum(['head', 'wife', 'child', 'other']).optional(),
}).extend(achievementSchema.shape);
export const personUpdateSchema = personCreateSchema.partial().omit({ householdId: true });
export const householdCreateSchema = z.object({
  branchId: id,
  headPersonId: id.optional(),
  head: z.object({ fullName: name, gender: z.enum(['m', 'f']), birthDate: isoDate.nullable().default(null) }).optional(),
}).refine((v) => v.headPersonId || v.head, { message: 'أدخل اسم رب الأسرة', path: ['head.fullName'] });
export const branchSchema = z.object({ name: z.string().trim().min(2, 'اسم الفرع قصير جدًا').max(60) });
export const marriageCreateSchema = z.object({ husbandId: id, wifeId: id, startDate: isoDate.nullable().default(null), createHouse: z.boolean().default(true) });
export const marriageUpdateSchema = z.object({ status: z.enum(['active', 'divorced', 'widowed']), endDate: isoDate.nullable().default(null) });

export const careSchema = z.object({
  providerPersonId: id.nullable().default(null),
  providerName: z.string().trim().max(120).nullable().default(null),
  providerRelation: z.string().trim().max(60).nullable().default(null),
  notes: z.string().max(1000).nullable().default(null),
}).refine((v) => v.providerPersonId || v.providerName, { message: 'حدد المعيل', path: ['providerName'] });

export const sponsorSchema = z.object({ kind: z.enum(['person', 'org']), name, contact: z.string().trim().max(120).nullable().default(null), notes: z.string().max(1000).nullable().default(null) });
export const CURRENCIES = ['ILS', 'USD', 'JOD', 'EUR'] as const;
export const sponsorshipSchema = z.object({
  orphanId: id, sponsorId: id,
  amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر').max(1_000_000),
  currency: z.enum(CURRENCIES),
  frequency: z.enum(['monthly', 'quarterly', 'yearly', 'once']),
  startDate: isoDate,
  endDate: isoDate.nullable().default(null),
}).refine((v) => !v.endDate || v.endDate >= v.startDate, { message: 'تاريخ النهاية قبل البداية', path: ['endDate'] });
export const sponsorshipUpdateSchema = z.object({ status: z.enum(['active', 'ended']).optional(), endDate: isoDate.nullable().optional() });

export const CHANGE_KINDS = ['add_newborn', 'record_death', 'marriage', 'divorce', 'edit_person', 'achievement'] as const;
export const changeRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add_newborn'), payload: z.object({ fullName: name, gender: z.enum(['m', 'f']), birthDate: isoDate, motherId: id.nullable().default(null) }) }),
  z.object({ kind: z.literal('record_death'), payload: z.object({ personId: id, vitalStatus: z.enum(['deceased', 'martyr']), deathDate: isoDate }) }),
  z.object({ kind: z.literal('marriage'), payload: z.object({ wifeName: name, wifePersonId: id.nullable().default(null), startDate: isoDate.nullable().default(null) }) }),
  z.object({ kind: z.literal('divorce'), payload: z.object({ marriageId: id, endDate: isoDate }) }),
  z.object({ kind: z.literal('edit_person'), payload: z.object({ personId: id, fullName: name.optional(), birthDate: isoDate.optional() }) }),
  z.object({ kind: z.literal('achievement'), payload: achievementSchema.extend({ personId: id }) }),
]);

export const GOVERNORATES = ['north', 'gaza', 'middle', 'khanyounis', 'rafah', 'abroad'] as const;
export const GOVERNORATE_LABELS: Record<(typeof GOVERNORATES)[number], string> = {
  north: 'شمال غزة', gaza: 'غزة', middle: 'الوسطى', khanyounis: 'خان يونس', rafah: 'رفح', abroad: 'خارج القطاع',
};
export const LIVING_STATUSES = ['home', 'displaced', 'shelter', 'tent', 'abroad'] as const;
export const LIVING_STATUS_LABELS: Record<(typeof LIVING_STATUSES)[number], string> = {
  home: 'في البيت', displaced: 'نازحون عند أقارب', shelter: 'مركز إيواء', tent: 'خيمة', abroad: 'خارج القطاع',
};
export const NEEDS = ['food', 'water', 'medicine', 'treatment', 'tent', 'clothes', 'money'] as const;
export const NEED_LABELS: Record<(typeof NEEDS)[number], string> = {
  food: 'طعام', water: 'ماء', medicine: 'دواء', treatment: 'علاج', tent: 'خيمة أو مأوى', clothes: 'ملابس', money: 'مساعدة مالية',
};
/** D23: area is a coarse place name only (neighborhood or camp), never a street address or coordinates. */
export const householdStatusSchema = z.object({
  governorate: z.enum(GOVERNORATES),
  area: z.string().trim().max(40, 'اكتب اسم المنطقة فقط').nullable().default(null),
  status: z.enum(LIVING_STATUSES),
  needs: z.array(z.enum(NEEDS)).max(NEEDS.length).default([]),
  note: z.string().trim().max(300, 'الملاحظة طويلة جدًا').nullable().default(null),
});
export const appTextSchema = z.object({ body: z.string().trim().max(20000, 'النص طويل جدًا') });
export const APP_TEXT_KEYS = ['history'] as const;
export const decideSchema = z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(500).optional(), role: z.enum(ROLES).optional() });
export const inviteSchema = z.object({ branchId: id, maxUses: z.number().int().min(1).max(500).default(20), days: z.number().int().min(1).max(60).default(14) });
export const userUpdateSchema = z.object({ role: z.enum(ROLES).optional(), status: z.enum(['active', 'blocked']).optional(), branchId: id.nullable().optional() });

export type AnnouncementInput = z.infer<typeof announcementSchema>;
export type SponsorshipInput = z.infer<typeof sponsorshipSchema>;
export type ChangeRequestInput = z.infer<typeof changeRequestSchema>;
