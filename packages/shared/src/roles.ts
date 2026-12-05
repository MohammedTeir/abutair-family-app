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
export const canEditAppTexts = (a: Actor) => a.role === 'high_committee';
export const canExport = (a: Actor) => a.role === 'high_committee';
export const canManageUsers = (a: Actor) => a.role === 'high_committee';
export function censusScope(a: Actor): 'all' | 'branch' | null {
  if (a.role === 'high_committee' || a.role === 'orphans_committee') return 'all';
  if (a.role === 'branch_rep') return 'branch';
  return null;
}
