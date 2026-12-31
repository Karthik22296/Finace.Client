export const STAFF_ROLES = {
  SuperAdmin: 'SuperAdmin',
  Owner: 'Owner',
  Manager: 'Manager',
  Accountant: 'Accountant',
  Agent: 'Agent',
  /** Legacy token retained only for backward compatibility during transition. */
  LegacyAdmin: 'Admin',
} as const;

export const MANAGE_COLLECTIONS_AND_REPORTS_ROLES: readonly string[] = [
  STAFF_ROLES.SuperAdmin,
  STAFF_ROLES.Owner,
  STAFF_ROLES.Manager,
  STAFF_ROLES.Accountant,
  STAFF_ROLES.LegacyAdmin,
];

export const CONFIGURE_COMPANY_ROLES: readonly string[] = [
  STAFF_ROLES.SuperAdmin,
  STAFF_ROLES.Owner,
  STAFF_ROLES.LegacyAdmin,
];

export const BRANCH_LEADERS_AND_ABOVE_ROLES: readonly string[] = [
  STAFF_ROLES.SuperAdmin,
  STAFF_ROLES.Owner,
  STAFF_ROLES.Manager,
  STAFF_ROLES.LegacyAdmin,
];

export const SUPER_ADMIN_ONLY_ROLES: readonly string[] = [
  STAFF_ROLES.SuperAdmin,
];

export const OWNER_MANAGEABLE_ROLES: readonly string[] = [
  STAFF_ROLES.Manager,
  STAFF_ROLES.Agent,
];

export function formatRoleLabel(role: string | null | undefined): string {
  switch ((role ?? '').trim().toLowerCase()) {
    case 'superadmin':
      return 'Super Admin';
    case 'owner':
      return 'Owner';
    case 'admin':
      return 'Administrator';
    case 'manager':
      return 'Manager';
    case 'accountant':
      return 'Accountant';
    case 'agent':
      return 'Field Agent';
    default:
      return role || 'Staff';
  }
}
