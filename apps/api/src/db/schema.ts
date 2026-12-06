import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const id = () => text('id').primaryKey();
const createdAt = () => text('created_at').notNull().default(now);

export const branches = sqliteTable('branches', {
  id: id(), name: text('name').notNull().unique(), createdAt: createdAt(),
  /** D49: the temporary «بلا فرع» branch for imported families with no branch. Hidden from members; the high committee moves its families out. */
  isHolding: integer('is_holding', { mode: 'boolean' }).notNull().default(false),
  /** D77: an archived branch is hidden from every list and picker; its past records keep its name. */
  archivedAt: text('archived_at'),
});

export const persons = sqliteTable('persons', {
  id: id(),
  fullName: text('full_name').notNull(),
  gender: text('gender', { enum: ['m', 'f'] }).notNull(),
  birthDate: text('birth_date'),
  fatherId: text('father_id'),
  motherId: text('mother_id'),
  isFamilyMember: integer('is_family_member', { mode: 'boolean' }).notNull().default(true),
  vitalStatus: text('vital_status', { enum: ['alive', 'deceased', 'martyr'] }).notNull().default('alive'),
  deathDate: text('death_date'),
  nationalIdEnc: text('national_id_enc'),
  notes: text('notes'),
  // Achievements (D24): self-reported via head's change request or entered by a rep.
  educationLevel: text('education_level', { enum: ['diploma', 'bachelor', 'master', 'phd'] }),
  major: text('major'),
  quranHafiz: integer('quran_hafiz', { mode: 'boolean' }).notNull().default(false),
  tawjihiYear: integer('tawjihi_year'),
  tawjihiAvg: integer('tawjihi_avg_x10'),
  occupation: text('occupation'),
  /** D46: photo (media id). Men only, enforced by the API: an adult with an account sets his own; a rep sets one for a deceased or martyr. */
  photoId: text('photo_id'),
  /** D48: the branch that owns a person who belongs to no household (an ancestor added from a descendant). Household members take their branch from the household. */
  branchId: text('branch_id'),
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull().default(now),
}, (t) => [index('persons_father').on(t.fatherId), index('persons_mother').on(t.motherId), index('persons_name').on(t.fullName)]);

export const households = sqliteTable('households', {
  id: id(), branchId: text('branch_id').notNull().references(() => branches.id), headPersonId: text('head_person_id').references(() => persons.id), createdAt: createdAt(),
}, (t) => [index('households_branch').on(t.branchId)]);

export const houses = sqliteTable('houses', {
  id: id(), householdId: text('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }), motherPersonId: text('mother_person_id').references(() => persons.id), createdAt: createdAt(),
}, (t) => [index('houses_household').on(t.householdId)]);

export const householdMembers = sqliteTable('household_members', {
  personId: text('person_id').primaryKey().references(() => persons.id, { onDelete: 'cascade' }),
  householdId: text('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  houseId: text('house_id').references(() => houses.id, { onDelete: 'set null' }),
  relation: text('relation', { enum: ['head', 'wife', 'child', 'other'] }).notNull(),
}, (t) => [index('hm_household').on(t.householdId)]);

export const marriages = sqliteTable('marriages', {
  id: id(),
  husbandId: text('husband_id').notNull().references(() => persons.id),
  wifeId: text('wife_id').notNull().references(() => persons.id),
  status: text('status', { enum: ['active', 'divorced', 'widowed'] }).notNull().default('active'),
  startDate: text('start_date'), endDate: text('end_date'), createdAt: createdAt(),
}, (t) => [index('marriages_h').on(t.husbandId), index('marriages_w').on(t.wifeId)]);

export const orphanCare = sqliteTable('orphan_care', {
  personId: text('person_id').primaryKey().references(() => persons.id, { onDelete: 'cascade' }),
  providerPersonId: text('provider_person_id').references(() => persons.id),
  providerName: text('provider_name'), providerRelation: text('provider_relation'), notes: text('notes'),
  updatedAt: text('updated_at').notNull().default(now),
});

/**
 * D49: the orphan file, read and written by the orphans committee and the high committee only (never the branch rep).
 * Account number, the guardian's national ID and both addresses are encrypted like national IDs; every reveal is audited.
 * Kept apart from orphan_care so the care form (which rewrites its whole row) can never wipe it.
 */
export const orphanFile = sqliteTable('orphan_file', {
  personId: text('person_id').primaryKey().references(() => persons.id, { onDelete: 'cascade' }),
  payMethod: text('pay_method', { enum: ['bank', 'wallet'] }),
  payInstitution: text('pay_institution'),
  accountEnc: text('account_enc'),
  accountHolder: text('account_holder'),
  guardianPhone: text('guardian_phone'),
  guardianPhone2: text('guardian_phone2'),
  guardianNationalIdEnc: text('guardian_national_id_enc'),
  addressCurrentEnc: text('address_current_enc'),
  addressOriginEnc: text('address_origin_enc'),
  needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull().default(now),
});

export const sponsors = sqliteTable('sponsors', {
  id: id(), kind: text('kind', { enum: ['person', 'org'] }).notNull(), name: text('name').notNull(), contact: text('contact'), notes: text('notes'), createdAt: createdAt(),
});

export const sponsorships = sqliteTable('sponsorships', {
  id: id(),
  orphanId: text('orphan_id').notNull().references(() => persons.id),
  sponsorId: text('sponsor_id').notNull().references(() => sponsors.id),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  frequency: text('frequency', { enum: ['monthly', 'quarterly', 'yearly', 'once'] }).notNull(),
  startDate: text('start_date').notNull(), endDate: text('end_date'),
  status: text('status', { enum: ['active', 'ended'] }).notNull().default('active'),
  createdAt: createdAt(),
}, (t) => [index('sp_orphan').on(t.orphanId), index('sp_sponsor').on(t.sponsorId)]);

export const users = sqliteTable('users', {
  id: id(),
  phone: text('phone').notNull(),
  personId: text('person_id').references(() => persons.id),
  role: text('role', { enum: ['member', 'head', 'branch_rep', 'orphans_committee', 'high_committee'] }).notNull().default('member'),
  branchId: text('branch_id').references(() => branches.id),
  status: text('status', { enum: ['pending', 'active', 'blocked'] }).notNull().default('pending'),
  /** The login question drawn for this account (D43); kept until a successful login so it cannot be re-rolled. */
  loginQuestion: text('login_question'),
  /** D59: read receipts, off by default; reciprocal (you see others' only while yours is on). */
  readReceipts: integer('read_receipts', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  deletedAt: text('deleted_at'),
  // Unique among active accounts only (DESIGN D41): sign-up is not phone-verified, so a pending squatter must not block the real owner.
}, (t) => [uniqueIndex('users_phone_active').on(t.phone).where(sql`status = 'active' AND deleted_at IS NULL`), index('users_phone').on(t.phone)]);

/** "Allow a new device" by a rep or the high committee (DESIGN D42): the next sign-in with the number gets in without questions. Single use, 30 minutes. */
export const deviceGrants = sqliteTable('device_grants', {
  id: id(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdBy: text('created_by').notNull(), expiresAt: text('expires_at').notNull(), usedAt: text('used_at'), createdAt: createdAt(),
}, (t) => [index('device_grants_user').on(t.userId)]);

/** Failed question-login attempts per phone (table name kept from the SMS era). */
export const otpGuard = sqliteTable('otp_guard', {
  phone: text('phone').primaryKey(), failures: integer('failures').notNull().default(0), lockedUntil: text('locked_until'),
});

export const sessions = sqliteTable('sessions', {
  id: id(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), refreshHash: text('refresh_hash').notNull(),
  expiresAt: text('expires_at').notNull(), revokedAt: text('revoked_at'), createdAt: createdAt(),
}, (t) => [uniqueIndex('sessions_hash').on(t.refreshHash), index('sessions_user').on(t.userId)]);

export const inviteCodes = sqliteTable('invite_codes', {
  id: id(), codeHash: text('code_hash').notNull(), branchId: text('branch_id').notNull().references(() => branches.id),
  createdBy: text('created_by').notNull(), expiresAt: text('expires_at').notNull(), maxUses: integer('max_uses').notNull(), uses: integer('uses').notNull().default(0), createdAt: createdAt(),
}, (t) => [uniqueIndex('invite_hash').on(t.codeHash)]);

export const joinRequests = sqliteTable('join_requests', {
  id: id(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), branchId: text('branch_id').notNull().references(() => branches.id),
  personId: text('person_id'), fullName: text('full_name').notNull(),
  kbaScore: integer('kba_score'), kbaTotal: integer('kba_total'),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  decidedBy: text('decided_by'), decidedAt: text('decided_at'), createdAt: createdAt(),
});

export const changeRequests = sqliteTable('change_requests', {
  id: id(), householdId: text('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }), requestedBy: text('requested_by').notNull(),
  kind: text('kind').notNull(), payload: text('payload').notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  decidedBy: text('decided_by'), reason: text('reason'), decidedAt: text('decided_at'), createdAt: createdAt(),
});

export const announcements = sqliteTable('announcements', {
  id: id(), kind: text('kind', { enum: ['death', 'wedding', 'meeting', 'alert', 'general', 'birth', 'engagement', 'graduation'] }).notNull(),
  title: text('title').notNull(), body: text('body').notNull().default(''), branchId: text('branch_id').references(() => branches.id),
  imageKey: text('image_key'), authorId: text('author_id'), createdAt: createdAt(), deletedAt: text('deleted_at'),
}, (t) => [index('ann_created').on(t.createdAt)]);

export const announcementReactions = sqliteTable('announcement_reactions', {
  announcementId: text('announcement_id').notNull().references(() => announcements.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), kind: text('kind').notNull(),
}, (t) => [primaryKey({ columns: [t.announcementId, t.userId] })]);

export const conversations = sqliteTable('conversations', {
  id: id(), kind: text('kind', { enum: ['channel', 'group', 'direct'] }).notNull(), title: text('title'), directKey: text('direct_key'),
  createdBy: text('created_by'), createdAt: createdAt(),
  /** D59: one pinned message. */
  pinnedMessageId: text('pinned_message_id'),
  /** D64: group picture (media kind 'group'). */
  photoId: text('photo_id'),
}, (t) => [uniqueIndex('conv_direct').on(t.directKey)]);

export const conversationMembers = sqliteTable('conversation_members', {
  conversationId: text('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  muted: integer('muted', { mode: 'boolean' }).notNull().default(false), lastReadAt: text('last_read_at'),
}, (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index('cm_user').on(t.userId)]);

export const messages = sqliteTable('messages', {
  id: id(), conversationId: text('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  senderId: text('sender_id').references(() => users.id, { onDelete: 'set null' }), body: text('body').notNull(), clientId: text('client_id').notNull(),
  /** D46: an image message (body may be empty). */
  mediaId: text('media_id'),
  /** D59: text, image, voice or announcement (a family-wide announcement shown as a card in the family channel). */
  kind: text('kind').notNull().default('text'),
  replyToId: text('reply_to_id'), refId: text('ref_id'), durationMs: integer('duration_ms'), waveform: text('waveform'),
  /** D59: edits keep the first text for the committee's review of reports. */
  editedAt: text('edited_at'), originalBody: text('original_body'),
  createdAt: createdAt(), deletedAt: text('deleted_at'),
}, (t) => [index('msg_conv_created').on(t.conversationId, t.createdAt), uniqueIndex('msg_client').on(t.senderId, t.clientId)]);

export const messageReactions = sqliteTable('message_reactions', {
  messageId: text('message_id').notNull().references(() => messages.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), emoji: text('emoji').notNull(), createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.messageId, t.userId] })]);

export const blocks = sqliteTable('blocks', {
  blockerId: text('blocker_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  blockedId: text('blocked_id').notNull().references(() => users.id, { onDelete: 'cascade' }), createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

export const reports = sqliteTable('reports', {
  id: id(), reporterId: text('reporter_id').notNull(), messageId: text('message_id'), userId: text('user_id'), announcementId: text('announcement_id'), mediaId: text('media_id'), reason: text('reason').notNull(),
  status: text('status', { enum: ['open', 'closed'] }).notNull().default('open'), createdAt: createdAt(),
});

export const pushTokens = sqliteTable('push_tokens', {
  token: text('token').primaryKey(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), platform: text('platform').notNull(), updatedAt: text('updated_at').notNull().default(now),
}, (t) => [index('push_user').on(t.userId)]);

export const auditLog = sqliteTable('audit_log', {
  id: id(), actorId: text('actor_id'), action: text('action').notNull(), entity: text('entity').notNull(), entityId: text('entity_id'), meta: text('meta'), createdAt: createdAt(),
}, (t) => [index('audit_created').on(t.createdAt)]);

/** Displacement and needs (D23): coarse area only, never coordinates or addresses. */
export const householdStatus = sqliteTable('household_status', {
  householdId: text('household_id').primaryKey().references(() => households.id, { onDelete: 'cascade' }),
  governorate: text('governorate', { enum: ['north', 'gaza', 'middle', 'khanyounis', 'rafah', 'abroad'] }).notNull(),
  area: text('area'),
  status: text('status', { enum: ['home', 'displaced', 'shelter', 'tent', 'abroad'] }).notNull(),
  needs: text('needs').notNull().default('[]'),
  note: text('note'),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull().default(now),
}, (t) => [index('hs_gov').on(t.governorate)]);

/** Every saved version of an app text, so an admin's edit can be recovered (D26). */
export const appTextRevisions = sqliteTable('app_text_revisions', {
  id: id(), key: text('key').notNull(), body: text('body').notNull(), updatedBy: text('updated_by'), createdAt: createdAt(),
}, (t) => [index('atr_key').on(t.key, t.createdAt)]);

/** Editable long texts (family history, D26). Written by admins. */
export const appTexts = sqliteTable('app_texts', {
  key: text('key').primaryKey(), body: text('body').notNull().default(''), updatedBy: text('updated_by'), updatedAt: text('updated_at').notNull().default(now),
});

/** D30: health and vulnerability. Sensitive: committees and the branch rep only; reads are audited. needs_review marks legacy imports to confirm. */
export const personHealth = sqliteTable('person_health', {
  personId: text('person_id').primaryKey().references(() => persons.id, { onDelete: 'cascade' }),
  chronicIllness: text('chronic_illness'), disability: text('disability'), warInjury: text('war_injury'),
  pregnant: integer('pregnant', { mode: 'boolean' }).notNull().default(false),
  dueDate: text('due_date'), nursingSince: text('nursing_since'), // D72
  needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
  updatedBy: text('updated_by'), updatedAt: text('updated_at').notNull().default(now),
});

/** D31: contact, origin, war damage; priority and admin notes are admin-only. */
export const householdProfile = sqliteTable('household_profile', {
  householdId: text('household_id').primaryKey().references(() => households.id, { onDelete: 'cascade' }),
  phonePrimary: text('phone_primary'), phoneSecondary: text('phone_secondary'),
  originArea: text('origin_area'), abroadCountry: text('abroad_country'), landmark: text('landmark'),
  warDamage: text('war_damage', { enum: ['none', 'minor', 'partial', 'total'] }),
  priority: integer('priority'), adminNotes: text('admin_notes'),
  needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
  updatedBy: text('updated_by'), updatedAt: text('updated_at').notNull().default(now),
}, (t) => [index('hp_priority').on(t.priority)]);

/** D34: aid requests a head sends; the branch rep answers. */
export const aidRequests = sqliteTable('aid_requests', {
  id: id(), householdId: text('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }), requestedBy: text('requested_by').notNull(),
  type: text('type', { enum: ['financial', 'medical', 'damage'] }).notNull(), description: text('description').notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected', 'done'] }).notNull().default('pending'),
  response: text('response'), decidedBy: text('decided_by'), decidedAt: text('decided_at'), createdAt: createdAt(),
}, (t) => [index('ar_household').on(t.householdId), index('ar_status').on(t.status)]);

/** D32: an aid distribution and who it was for. */
export const aidCampaigns = sqliteTable('aid_campaigns', {
  id: id(), title: text('title').notNull(), kind: text('kind').notNull(), date: text('date').notNull(), place: text('place'),
  branchId: text('branch_id').references(() => branches.id), notes: text('notes'),
  status: text('status', { enum: ['open', 'closed'] }).notNull().default('open'), createdBy: text('created_by'), createdAt: createdAt(),
}, (t) => [index('ac_date').on(t.date)]);
export const aidRecipients = sqliteTable('aid_recipients', {
  campaignId: text('campaign_id').notNull().references(() => aidCampaigns.id, { onDelete: 'cascade' }),
  householdId: text('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['pending', 'received', 'absent'] }).notNull().default('pending'),
  note: text('note'), notifiedAt: text('notified_at'), markedBy: text('marked_by'), markedAt: text('marked_at'),
}, (t) => [primaryKey({ columns: [t.campaignId, t.householdId] }), index('arc_household').on(t.householdId)]);

/** D35: in-app notifications. The push on the lock screen is generic; the text lives here. */
export const notifications = sqliteTable('notifications', {
  id: id(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(), body: text('body').notNull().default(''), kind: text('kind').notNull(), refId: text('ref_id'),
  createdAt: createdAt(), readAt: text('read_at'),
}, (t) => [index('notif_user').on(t.userId, t.createdAt)]);

/** D46: every stored photo or document. The R2 object key is the id. `refId` points at what it belongs to
 * (person, announcement, message, aid request); reads are authorised from that. Aid documents are AES-GCM encrypted. */
export const media = sqliteTable('media', {
  id: id(),
  kind: text('kind', { enum: ['avatar', 'memorial', 'announcement', 'chat', 'aid_doc', 'orphan', 'voice', 'group'] }).notNull(),
  refId: text('ref_id').notNull(),
  uploaderId: text('uploader_id'),
  bytes: integer('bytes').notNull(),
  encrypted: integer('encrypted', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  deletedAt: text('deleted_at'),
}, (t) => [index('media_ref').on(t.refId)]);
