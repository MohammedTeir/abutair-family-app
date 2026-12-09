import { z } from 'zod';
import { ROLES } from './roles';
import { KBA_KEYS } from './rules';

const id = z.string().min(1).max(64);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح');
const name = z.string().trim().min(2, 'الاسم قصير جدًا').max(120, 'الاسم طويل جدًا');

export const phoneSchema = z.string().trim().min(8, 'رقم الجوال غير صالح').max(20, 'رقم الجوال غير صالح');
/** Sign-up needs no SMS (DESIGN D41): the account stays pending until the branch rep approves it after calling the number. */
export const registerSchema = z.object({ phone: phoneSchema });
/**
 * Login on a new device by ONE registry question (DESIGN D43, owner decision). The server draws the question once per
 * account and keeps it until a successful login, so reloading cannot swap it for an easier one; it scores only that one.
 */
export const questionStartSchema = z.object({ phone: phoneSchema });
export const questionLoginSchema = z.object({ phone: phoneSchema, answer: z.string().trim().max(40) });
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

/** D54: no invite codes. Pick the branch, then either "this is me" on a registry name (its name is used) or type the name. */
export const joinSchema = z.object({
  fullName: name.optional(),
  branchId: id,
  personId: id.optional(),
  /** Optional answers to registry questions (DESIGN D41). Only a score is stored, and only the rep sees it. */
  answers: z.partialRecord(z.enum(KBA_KEYS), z.string().trim().max(40)).optional(),
}).refine((v) => v.personId || v.fullName, { message: 'اكتب اسمك الرباعي', path: ['fullName'] });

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
export const messageSchema = z.object({ body: z.string().trim().min(1, 'الرسالة فارغة').max(4000), clientId: z.string().min(8).max(64), replyToId: id.optional() });
/** D59: the reactions offered in the message sheet (the six used most first, the rest behind +). The server accepts only these. */
export const CHAT_REACTIONS = ['❤️', '👍', '👎', '😂', '🤣', '😢', '😭', '😮', '😡', '😍', '🥰', '🤲', '🙏', '👏', '🙌', '💪', '🎉', '✅', '🔥', '💯', '🌹', '🤍', '✨', '💔'] as const;
export const CHAT_EDIT_MINUTES = 15;
export const VOICE_MAX_SECONDS = 180;
export const messageEditSchema = z.object({ body: z.string().trim().min(1, 'الرسالة فارغة').max(4000) });
// D78: only the app's own list: the custom emoji box was removed, and free text up to 32 characters let anyone post words as a 'reaction'.
export const messageReactSchema = z.object({ emoji: z.enum(CHAT_REACTIONS).nullable() });
export const pinSchema = z.object({ messageId: id.nullable() });
export const chatSettingsSchema = z.object({ readReceipts: z.boolean() });
export const reportSchema = z.object({ messageId: id.optional(), userId: id.optional(), announcementId: id.optional(), mediaId: id.optional(), reason: z.string().trim().min(3).max(500) })
  .refine((v) => v.messageId || v.userId || v.announcementId || v.mediaId, { message: 'حدد الرسالة أو الشخص أو الإعلان أو الصورة' });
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
  nationalId: z.string().regex(/^\d{9}$/, 'رقم الهوية 9 أرقام').nullable().optional(),
  notes: z.string().max(1000).nullable().default(null),
  householdId: id.optional(),
  houseId: id.nullable().optional(),
  relation: z.enum(['head', 'wife', 'child', 'other']).optional(),
  occupation: z.string().trim().max(60, 'المهنة طويلة جدًا').nullable().optional(),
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

// D49: a widow whose late husband is not in the registry (imported families headed by a woman). Deceased or martyr only;
// the household's children with no father recorded can be linked to him in the same step.
export const lateHusbandSchema = z.object({
  fullName: name,
  vitalStatus: z.enum(['deceased', 'martyr'], { error: 'اختر الحالة' }),
  deathDate: isoDate.nullable().default(null),
  isFamilyMember: z.boolean(),
  childIds: z.array(id).max(30).default([]),
});
// D49: the orphan file. No defaults on purpose: a field left out keeps its stored value, null clears it.
// (The account number and addresses are never sent back to the form, so a save that omits them must not erase them.)
const optText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
export const orphanFileSchema = z.object({
  payMethod: z.enum(['bank', 'wallet']).nullable().optional(),
  payInstitution: optText(80),
  account: z.string().trim().regex(/^[0-9][0-9 -]{3,33}$/, 'رقم الحساب أرقام فقط').nullable().optional(),
  accountHolder: optText(120),
  guardianPhone: z.string().trim().regex(/^\+?[0-9\s-]{8,20}$/, 'رقم الجوال غير صالح').nullable().optional(),
  guardianPhone2: z.string().trim().regex(/^\+?[0-9\s-]{8,20}$/, 'رقم الجوال غير صالح').nullable().optional(),
  guardianNationalId: z.string().regex(/^\d{9}$/, 'رقم الهوية 9 أرقام').nullable().optional(),
  addressCurrent: optText(300),
  addressOrigin: optText(300),
  needsReview: z.boolean().optional(),
});
export const householdMoveSchema = z.object({ branchId: id });
/** D77: move several households at once (selected in the branch screen). One batch: all move or none. */
export const householdMoveManySchema = z.object({ ids: z.array(id).min(1, 'اختر أسرة واحدة على الأقل').max(1000), branchId: id });

export const CHANGE_KINDS = ['add_newborn', 'record_death', 'marriage', 'divorce', 'edit_person', 'achievement', 'link_parent'] as const;

// D48: parent links. A person's father or mother is an existing registry person (parentId), or nobody (null = unlink).
export const PARENT_ROLES = ['father', 'mother'] as const;
export const parentLinkSchema = z.object({ role: z.enum(PARENT_ROLES), parentId: id.nullable() });
// D48: a parent missing from the registry (a grandfather from before the app). Name and vital status only; vital status has
// no default so nobody is recorded alive by accident. isFamilyMember = false marks a mother from outside the family.
export const ancestorCreateSchema = z.object({
  role: z.enum(PARENT_ROLES),
  fullName: name,
  vitalStatus: z.enum(['alive', 'deceased', 'martyr'], { error: 'اختر الحالة' }),
  isFamilyMember: z.boolean(),
});
// The head's request: link a member of his household to a registered parent, or name one who is not registered.
const linkParentPayload = z.object({
  personId: id, role: z.enum(PARENT_ROLES), parentId: id.nullable().default(null), parentName: name.nullable().default(null),
  vitalStatus: z.enum(['alive', 'deceased', 'martyr']).nullable().default(null),
}).refine((v) => !!v.parentId !== !!v.parentName, { message: 'اختر الوالد من السجل أو اكتب اسمه', path: ['parentId'] })
  .refine((v) => !v.parentName || !!v.vitalStatus, { message: 'اختر الحالة', path: ['vitalStatus'] });
export const changeRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add_newborn'), payload: z.object({ fullName: name, gender: z.enum(['m', 'f']), birthDate: isoDate, motherId: id.nullable().default(null) }) }),
  z.object({ kind: z.literal('record_death'), payload: z.object({ personId: id, vitalStatus: z.enum(['deceased', 'martyr']), deathDate: isoDate }) }),
  z.object({ kind: z.literal('marriage'), payload: z.object({ wifeName: name, wifePersonId: id.nullable().default(null), startDate: isoDate.nullable().default(null) }) }),
  z.object({ kind: z.literal('divorce'), payload: z.object({ marriageId: id, endDate: isoDate }) }),
  z.object({ kind: z.literal('edit_person'), payload: z.object({ personId: id, fullName: name.optional(), birthDate: isoDate.optional() }) }),
  z.object({ kind: z.literal('achievement'), payload: achievementSchema.extend({ personId: id }) }),
  z.object({ kind: z.literal('link_parent'), payload: linkParentPayload }),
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
/** baseUpdatedAt: the version the editor started from; a save over a newer version is refused (several admins edit it). */
export const appTextSchema = z.object({ body: z.string().trim().max(20000, 'النص طويل جدًا'), baseUpdatedAt: z.string().max(40).nullable().optional() });
export const APP_TEXT_KEYS = ['history'] as const;
export const decideSchema = z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(500).optional(), role: z.enum(ROLES).optional() });
export const userUpdateSchema = z.object({ role: z.enum(ROLES).optional(), status: z.enum(['active', 'blocked']).optional(), branchId: id.nullable().optional() });


// ---------- D30: health and vulnerability (sensitive) ----------
/** Short labels only, e.g. "سكري" or "بتر في الساق". No diagnoses, reports or medicine names. */
const healthText = z.string().trim().max(60, 'اكتب وصفًا قصيرًا فقط').nullable().default(null);
export const personHealthSchema = z.object({ chronicIllness: healthText, disability: healthText, warInjury: healthText, pregnant: z.boolean().default(false),
  /** D72: the expected birth date (the app asks for the month and works it out), and the baby's birth date while breastfeeding. */
  dueDate: isoDate.nullable().default(null), nursingSince: isoDate.nullable().default(null) });

// ---------- D31: household profile, contact and priority ----------
export const WAR_DAMAGE = ['none', 'minor', 'partial', 'total'] as const;
export const WAR_DAMAGE_LABELS: Record<(typeof WAR_DAMAGE)[number], string> = { none: 'لا أضرار', minor: 'أضرار بسيطة', partial: 'هدم جزئي', total: 'هدم كلي' };
const phoneOpt = z.string().trim().regex(/^\+?[0-9٠-٩\s-]{8,20}$/, 'رقم الجوال غير صالح').nullable().default(null);
export const householdProfileSchema = z.object({
  phonePrimary: phoneOpt,
  phoneSecondary: phoneOpt,
  originArea: z.string().trim().max(40, 'اكتب اسم المنطقة فقط').nullable().default(null),
  abroadCountry: z.string().trim().max(40, 'اسم الدولة طويل جدًا').nullable().default(null),
  /** D40: a nearby public landmark (mosque, school, roundabout). Never a house number or coordinates. */
  landmark: z.string().trim().max(60, 'اكتب معلمًا قريبًا فقط').nullable().default(null),
  warDamage: z.enum(WAR_DAMAGE).nullable().default(null),
});
export const householdAdminSchema = z.object({
  priority: z.number().int().min(1, 'الأولوية من 1 إلى 5').max(5, 'الأولوية من 1 إلى 5').nullable(),
  adminNotes: z.string().trim().max(1000, 'الملاحظات طويلة جدًا').nullable().default(null),
});

// ---------- D34: aid requests from a head of household ----------
export const AID_REQUEST_TYPES = ['financial', 'medical', 'damage'] as const;
export const AID_REQUEST_TYPE_LABELS: Record<(typeof AID_REQUEST_TYPES)[number], string> = { financial: 'مساعدة مالية', medical: 'مساعدة طبية', damage: 'أضرار البيت' };
export const AID_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'done'] as const;
export const AID_REQUEST_STATUS_LABELS: Record<(typeof AID_REQUEST_STATUSES)[number], string> = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض', done: 'تم التنفيذ' };
export const aidRequestSchema = z.object({
  type: z.enum(AID_REQUEST_TYPES),
  description: z.string().trim().min(10, 'اشرح الطلب في جملة على الأقل').max(1000, 'النص طويل جدًا'),
});
export const aidRequestDecideSchema = z.object({
  status: z.enum(['approved', 'rejected', 'done']),
  response: z.string().trim().max(500, 'الرد طويل جدًا').nullable().default(null),
});

// ---------- D32: aid campaigns (distribution) ----------
export const AID_KINDS = ['food', 'cash', 'medical', 'school', 'clothes', 'hygiene', 'other'] as const;
export const AID_KIND_LABELS: Record<(typeof AID_KINDS)[number], string> = { food: 'سلة غذائية', cash: 'مساعدة نقدية', medical: 'مساعدة طبية', school: 'قرطاسية ومدرسة', clothes: 'ملابس', hygiene: 'مواد نظافة', other: 'أخرى' };
export const RECIPIENT_STATUSES = ['pending', 'received', 'absent'] as const;
export const RECIPIENT_STATUS_LABELS: Record<(typeof RECIPIENT_STATUSES)[number], string> = { pending: 'لم يستلم بعد', received: 'استلم', absent: 'لم يحضر' };
export const campaignSchema = z.object({
  title: z.string().trim().min(3, 'العنوان قصير جدًا').max(80, 'العنوان طويل جدًا'),
  kind: z.enum(AID_KINDS),
  date: isoDate,
  place: z.string().trim().max(60, 'اكتب اسم المكان فقط').nullable().default(null),
  branchId: id.nullable().default(null),
  notes: z.string().trim().max(500, 'الملاحظات طويلة جدًا').nullable().default(null),
});
/** Choose households by what the registry already knows. All fields optional; together they narrow (AND). */
export const recipientFilterSchema = z.object({
  branchId: id.optional(),
  governorate: z.enum(GOVERNORATES).optional(),
  livingStatus: z.enum(LIVING_STATUSES).optional(),
  need: z.enum(NEEDS).optional(),
  maxPriority: z.number().int().min(1).max(5).optional(),
});
export const addRecipientsSchema = z.object({
  householdIds: z.array(id).min(1).max(2000).optional(),
  filter: recipientFilterSchema.optional(),
}).refine((v) => v.householdIds || v.filter, { message: 'اختر الأسر أو حدد التصفية', path: ['filter'] });
export const recipientUpdateSchema = z.object({ status: z.enum(RECIPIENT_STATUSES), note: z.string().trim().max(200, 'الملاحظة طويلة جدًا').nullable().default(null) });
export const campaignUpdateSchema = z.object({ status: z.enum(['open', 'closed']) });

// ---------- D35: targeted notifications ----------
export const audienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('branch'), branchId: id }),
  z.object({ kind: z.literal('households'), householdIds: z.array(id).min(1).max(2000) }),
  z.object({ kind: z.literal('campaign'), campaignId: id }),
  z.object({ kind: z.literal('filter'), filter: recipientFilterSchema }),
]);
export const notifySchema = z.object({
  title: z.string().trim().min(3, 'العنوان قصير جدًا').max(80, 'العنوان طويل جدًا'),
  body: z.string().trim().max(500, 'النص طويل جدًا').default(''),
  audience: audienceSchema,
});

// ---------- D37: export with chosen columns ----------
export const EXPORT_COLUMNS = ['branch', 'head', 'members', 'children', 'governorate', 'area', 'living', 'needs', 'phone', 'phone2', 'priority', 'warDamage', 'origin', 'landmark', 'abroad', 'healthCases', 'notes'] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];
export const EXPORT_COLUMN_LABELS: Record<ExportColumn, string> = {
  branch: 'الفرع', head: 'رب الأسرة', members: 'عدد الأفراد', children: 'أطفال دون 16', governorate: 'المحافظة', area: 'المنطقة', living: 'مكان السكن', needs: 'الاحتياجات',
  phone: 'الهاتف', phone2: 'هاتف بديل', priority: 'الأولوية', warDamage: 'أضرار البيت', origin: 'المنطقة الأصلية', landmark: 'أقرب معلم', abroad: 'دولة الاغتراب', healthCases: 'حالات صحية', notes: 'ملاحظات إدارية',
};

export type AnnouncementInput = z.infer<typeof announcementSchema>;
export type SponsorshipInput = z.infer<typeof sponsorshipSchema>;
export type ChangeRequestInput = z.infer<typeof changeRequestSchema>;
