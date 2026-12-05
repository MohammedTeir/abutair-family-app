export const ROLES = ['member', 'head', 'branch_rep', 'orphans_committee', 'high_committee'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  member: 'عضو',
  head: 'رب أسرة',
  branch_rep: 'مندوب فرع',
  orphans_committee: 'لجنة الأيتام',
  high_committee: 'اللجنة العليا',
};

export type Actor = { userId: string; role: Role; branchId: string | null; personId: string | null; householdId?: string | null };

export const isAdminRole = (r: Role) => r === 'branch_rep' || r === 'orphans_committee' || r === 'high_committee';

/** Can this actor see full household details (not just names) for a household in `branchId`? */
export function canSeeHouseholdDetails(a: Actor, branchId: string, householdId?: string): boolean {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return true;
  if (a.role === 'branch_rep') return a.branchId === branchId;
  return !!householdId && a.householdId === householdId;
}
export function canEditRegistry(a: Actor, branchId: string): boolean {
  if (a.role === 'high_committee') return true;
  return a.role === 'branch_rep' && a.branchId === branchId;
}
export function canReadOrphans(a: Actor, branchId?: string | null): boolean {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return true;
  return a.role === 'branch_rep' && !!branchId && a.branchId === branchId;
}
export const canEditOrphans = (a: Actor) => a.role === 'high_committee' || a.role === 'orphans_committee';
export const canReadNationalId = (a: Actor) => a.role === 'high_committee' || a.role === 'orphans_committee';
export function canPostAnnouncement(a: Actor, branchId: string | null): boolean {
  if (a.role === 'high_committee') return true;
  return a.role === 'branch_rep' && branchId !== null && a.branchId === branchId;
}
export function canDecideRequests(a: Actor, branchId: string): boolean {
  return canEditRegistry(a, branchId);
}
export const canSeeAudit = (a: Actor) => a.role === 'high_committee';
/** Reviews chat reports and acts on them (remove message, block sender). */
export const canModerate = (a: Actor) => a.role === 'high_committee';
/** Displacement and needs (D23): committees see all; a branch rep sees their branch. */
export function canReadNeeds(a: Actor, branchId?: string | null): boolean {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return true;
  return a.role === 'branch_rep' && !!branchId && a.branchId === branchId;
}
/** Head of the household (checked by the caller), rep of its branch, or high committee. */
export const canEditNeeds = (a: Actor, branchId: string) => canEditRegistry(a, branchId);
/** D26 (changed 2026-12-05 by the owner): every admin role writes the family history; each save keeps a revision. */
export const canEditAppTexts = (a: Actor) => isAdminRole(a.role);
export const canExport = (a: Actor) => a.role === 'high_committee';
export const canManageUsers = (a: Actor) => a.role === 'high_committee';
export function censusScope(a: Actor): 'all' | 'branch' | null {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return 'all';
  if (a.role === 'branch_rep') return 'branch';
  return null;
}
/** D30: health and vulnerability. Read by committees and the branch rep (every read audited); written by the rep or high committee. */
export const canReadHealth = (a: Actor, branchId?: string | null) => canReadNeeds(a, branchId);
export const canEditHealth = (a: Actor, branchId: string) => canEditRegistry(a, branchId);
/** D32: aid campaigns. A family-wide campaign (no branch) is the high committee's; a branch campaign is also its rep's. */
export function canManageAid(a: Actor, branchId: string | null): boolean {
  if (a.role === 'high_committee') return true;
  return a.role === 'branch_rep' && branchId !== null && a.branchId === branchId;
}
export const canReadAid = (a: Actor, branchId?: string | null) => canReadNeeds(a, branchId);
/** D35: targeted notifications follow the same scope as campaigns. */
export const canNotify = (a: Actor, branchId: string | null) => canManageAid(a, branchId);
/** D36: the printable family file holds everything, health included; high committee only. */
export const canPrintFamilyFile = (a: Actor) => a.role === 'high_committee';
/**
 * Who can allow a new device for an account without questions (DESIGN D42): for accounts with too little data, a lock,
 * or an admin role. High committee: anyone. Branch rep: members and heads of their own branch only, never another admin
 * (that would hand over the admin's powers).
 */
export function canGrantDevice(a: Actor, target: { role: Role; branchId: string | null }): boolean {
  if (a.role === 'high_committee') return true;
  return a.role === 'branch_rep' && !!a.branchId && target.branchId === a.branchId && (target.role === 'member' || target.role === 'head');
}
export const canOpenDeviceGrants = (a: Actor) => a.role === 'high_committee' || (a.role === 'branch_rep' && !!a.branchId);
