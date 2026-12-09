import type { Role } from './roles';
import type { OrphanKind, VitalStatus } from './rules';

export type Me = { id: string; phone: string; role: Role; status: 'pending' | 'active' | 'blocked'; branchId: string | null; personId: string | null; householdId: string | null; fullName: string | null; branchName: string | null; joinStatus: 'pending' | 'approved' | 'rejected' | null;
  /** D46: photos are on (R2 enabled); this account's photo; whether it may have one (adult man with a registry record). */
  photos?: boolean; photoId?: string | null; canHavePhoto?: boolean;
  /** D59: read receipts on for this account. */
  readReceipts?: boolean };
export type Tokens = { accessToken: string; refreshToken: string; expiresIn: number };
export type Branch = { id: string; name: string; households: number; isHolding?: boolean };
export type Announcement = { id: string; kind: 'death' | 'wedding' | 'meeting' | 'alert' | 'general' | 'birth' | 'engagement' | 'graduation'; title: string; body: string; branchId: string | null; branchName: string | null; authorName: string | null; createdAt: string; reactions: { condolence: number; congrats: number }; myReaction: string | null; imageId?: string | null; authorId?: string | null };
export type PersonCard = { id: string; fullName: string; gender: 'm' | 'f'; birthDate: string | null; vitalStatus: VitalStatus; deathDate: string | null; relation: string | null; orphanKind: OrphanKind | null; isWidow: boolean; sponsored: boolean | null; isFamilyMember: boolean };
export type House = { id: string; motherId: string | null; motherName: string | null; members: PersonCard[] };
export type HouseholdDetail = { id: string; branchId: string; branchName: string; head: PersonCard | null; houses: House[]; others: PersonCard[]; detailLevel: 'full' | 'names' };
export type HouseholdRow = { id: string; headName: string; members: number; orphans: number | null; needsReview?: boolean };
export type Conversation = { id: string; kind: 'channel' | 'group' | 'direct'; title: string; lastMessage: string | null; lastAt: string | null; unread: number; muted: boolean; photoId?: string | null };
export type MessageKind = 'text' | 'image' | 'voice' | 'announcement';
export type Reaction = { emoji: string; count: number; mine: boolean };
/** D59. For voice and announcement messages `body` is a readable fallback for older app versions; `mediaId` is for images only. */
export type Message = { id: string; conversationId: string; senderId: string; senderName: string; body: string; createdAt: string; clientId: string; mediaId?: string | null; senderPhotoId?: string | null;
  kind?: MessageKind; voiceId?: string | null; durationMs?: number | null; waveform?: string | null; refId?: string | null; editedAt?: string | null;
  replyTo?: { id: string; senderName: string; body: string; kind: MessageKind } | null; reactions?: Reaction[] };
/** D59: what a conversation screen needs besides its messages. readAt: other members' last read time, only when both sides have receipts on (never the family channel). */
export type ConversationMeta = { memberCount?: number; photoId?: string | null; canEditPhoto?: boolean; id: string; kind: 'channel' | 'group' | 'direct'; title: string; muted: boolean; pinned: Message | null; canPin: boolean; receipts: boolean; readAt: string[] | null };
/** Live events from the conversation's Durable Object. No per-viewer data: clients refetch what depends on them. */
export type ChatEvent = { type: 'message'; message: Message } | { type: 'edit'; message: Message } | { type: 'delete'; id: string } | { type: 'reactions'; id: string } | { type: 'pin' } | { type: 'read' };
export type Census = { scope: 'all' | 'branch'; branches: { id: string; name: string; households: number; people: number; widows: number; orphans: number; unsponsored: number; endingSoon: number }[]; totals: { households: number; people: number; widows: number; orphans: number; unsponsored: number; endingSoon: number } };
export type OrphanRow = { id: string; fullName: string; age: number; branchName: string; kind: OrphanKind; sponsored: boolean; providerName: string | null };
export type Sponsorship = { id: string; sponsorId: string; sponsorName: string; sponsorKind: 'person' | 'org'; amountMinor: number; currency: string; frequency: string; startDate: string; endDate: string | null; status: 'active' | 'ended' };
export type OrphanDetail = OrphanRow & { birthDate: string; householdId: string | null; care: { providerPersonId: string | null; providerName: string | null; providerRelation: string | null; notes: string | null } | null; sponsorships: Sponsorship[] };
export type Sponsor = { id: string; kind: 'person' | 'org'; name: string; contact: string | null; activeCount: number };
export type RequestRow = { id: string; type: 'join' | 'change'; kind: string; title: string; subtitle: string; branchName: string | null; createdAt: string; payload?: unknown; detail?: string;
  /** D58: registry answers mostly did not match; shown to the rep as a red warning. */
  kbaWeak?: boolean; dupes?: number };
export type AuditRow = { id: string; actorName: string; actorId: string | null; action: string; entity: string; entityId: string | null; createdAt: string };
export type ReportRow = { id: string; reason: string; status: 'open' | 'closed'; createdAt: string; reporterName: string; messageId: string | null; messageBody: string | null; messageDeleted: boolean; reportedUserId: string | null; reportedName: string | null;
  /** D46: a reported image (chat photo or announcement image) and the announcement it belongs to. */
  messageMediaId?: string | null; announcementId?: string | null;
  /** D59: a reported voice message, and the first text of an edited message. */
  messageVoiceId?: string | null; messageOriginal?: string | null; announcementTitle?: string | null; announcementImageId?: string | null;
  /** D46: a reported account or memorial photo. */
  mediaId?: string | null; mediaKind?: string | null };
export type DirectoryRow = { personId: string; fullName: string; branchName: string; householdId: string | null; userId: string | null };

export type TreeNode = { id: string; fullName: string; gender: 'm' | 'f'; vitalStatus: VitalStatus; isFamilyMember: boolean; photoId?: string | null };
export type FamilyTree = { person: TreeNode; ancestors: TreeNode[]; mother: TreeNode | null; spouses: (TreeNode & { marriageStatus: 'active' | 'divorced' | 'widowed' })[]; children: TreeNode[]; siblings: TreeNode[] };
export type MemorialRow = { id: string; fullName: string; vitalStatus: 'deceased' | 'martyr'; deathDate: string | null; branchName: string | null; photoId?: string | null; years?: number };
export type FamilyStats = { branches: number; households: number; members: number; inLaws: number; martyrs: number; deceased: number; hafiz: number; graduates: number };
export type PrideData = {
  counts: { hafiz: number; diploma: number; bachelor: number; master: number; phd: number; tawjihiTop: number };
  hafiz: { id: string; fullName: string; branchName: string | null; photoId?: string | null }[];
  graduates: { id: string; fullName: string; branchName: string | null; photoId?: string | null; level: 'diploma' | 'bachelor' | 'master' | 'phd'; major: string | null }[];
  tawjihi: { id: string; fullName: string; branchName: string | null; photoId?: string | null; year: number; avg: number }[];
};
export type HouseholdStatus = { householdId: string; governorate: string; area: string | null; status: string; needs: string[]; note: string | null; updatedAt: string; updatedByName: string | null };
export type NeedsSummary = {
  reported: number; totalHouseholds: number;
  byGovernorate: Record<string, number>; byStatus: Record<string, number>; byNeed: Record<string, number>;
  /** D33: children of the households in view (after filters), by age band; and pregnancies recorded. */
  childrenByAge: Record<string, number>; pregnant: number; nursing: number; pregnancyOverdue: number;
  rows: (HouseholdStatus & { headName: string | null; branchName: string })[];
};
export type AppText = { key: string; body: string; updatedAt: string | null; updatedByName: string | null };
export type Achievements = { educationLevel: 'diploma' | 'bachelor' | 'master' | 'phd' | null; major: string | null; quranHafiz: boolean; tawjihiYear: number | null; tawjihiAvg: number | null };

/** D72: `pregnant`, `dueDate` and `nursingSince` are as stored; `pregnantNow`, `pregnancyMonth`, `pregnancyOverdue` and `nursing` are worked out for today. */
export type PersonHealth = { chronicIllness: string | null; disability: string | null; warInjury: string | null; pregnant: boolean;
  dueDate: string | null; nursingSince: string | null; pregnantNow: boolean; pregnancyMonth: number | null; pregnancyOverdue: boolean; nursing: boolean; needsReview: boolean; updatedAt: string | null };
export type PrioritySuggestion = { priority: 1 | 2 | 3 | 4 | 5; score: number; reasons: string[] };
export type HouseholdProfile = {
  householdId: string;
  phonePrimary: string | null; phoneSecondary: string | null; originArea: string | null; abroadCountry: string | null; landmark: string | null;
  warDamage: 'none' | 'minor' | 'partial' | 'total' | null; needsReview: boolean; updatedAt: string | null;
  /** Admin-only fields; absent for the household itself. */
  admin?: { priority: number | null; adminNotes: string | null; suggested: PrioritySuggestion };
};
export type AidRequest = { id: string; householdId: string; type: 'financial' | 'medical' | 'damage'; description: string; status: 'pending' | 'approved' | 'rejected' | 'done'; response: string | null; createdAt: string; decidedAt: string | null; headName?: string | null; branchName?: string; documents?: string[] };
export type Campaign = { id: string; title: string; kind: string; date: string; place: string | null; branchId: string | null; branchName: string | null; notes: string | null; status: 'open' | 'closed'; createdAt: string; counts: { total: number; received: number; absent: number; pending: number } };
export type CampaignRecipient = { householdId: string; headName: string | null; branchName: string; status: 'pending' | 'received' | 'absent'; note: string | null; notifiedAt: string | null; markedAt: string | null; markedByName: string | null; priority: number | null };
export type CampaignDetail = Campaign & { recipients: CampaignRecipient[] };
export type MyAid = { campaigns: { id: string; title: string; kind: string; date: string; place: string | null; status: 'pending' | 'received' | 'absent'; campaignStatus: 'open' | 'closed' }[]; requests: AidRequest[] };
export type AppNotification = { id: string; title: string; body: string; kind: string; refId: string | null; createdAt: string; readAt: string | null };
export type CompletenessRow = { householdId: string; headName: string | null; branchName: string; members: number; missing: ('phone' | 'status' | 'birth' | 'review')[] };
export type Completeness = { total: number; complete: number; missingPhone: number; missingStatus: number; missingBirth: number; needsReview: number; rows: CompletenessRow[] };
export type FamilyFile = {
  generatedAt: string; household: HouseholdDetail; profile: HouseholdProfile | null; status: HouseholdStatus | null;
  health: Record<string, PersonHealth>; occupations: Record<string, string>;
};

/** D48: a search result when picking a parent. birthYear and vitalStatus are sent to admins only, to tell same-named people apart. */
/** D49: orphan file as listed (secrets shown only as present or absent; GET …/file/reveal returns them, audited). */
export type OrphanFileView = { payMethod: 'bank' | 'wallet' | null; payInstitution: string | null; accountHolder: string | null; guardianPhone: string | null; guardianPhone2: string | null;
  hasAccount: boolean; hasGuardianNationalId: boolean; hasAddress: boolean; needsReview: boolean; updatedAt: string | null; photoId: string | null; gender: 'm' | 'f' };
export type OrphanFileSecrets = { account: string | null; guardianNationalId: string | null; addressCurrent: string | null; addressOrigin: string | null };
export type ParentCandidate = { id: string; fullName: string; fatherName: string | null; grandfatherName: string | null; greatGrandfatherName?: string | null; branchName: string | null; birthYear?: number | null; vitalStatus?: VitalStatus; isFamilyMember?: boolean };
