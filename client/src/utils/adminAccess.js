// Administration is decided by the role the account is acting as. `roles`
// holds every role assigned to the account and powers role switching, so a
// teacher account that also holds admin must not reach admin pages while it
// acts as a teacher; switching back to the admin role restores them.
export const ADMIN_ROLES = ["admin", "super_admin"];

export const isAdminOnly = (roles = []) =>
  roles.length > 0 && roles.every((role) => ADMIN_ROLES.includes(role));

/**
 * Whether these roles open a page. Administration pages, and pages marked
 * `activeRoleOnly`, follow the role the account is acting as; the others also
 * open for a role that is only assigned.
 */
export const hasRoleFor = (user, roles = [], { activeRoleOnly = false } = {}) => {
  if (roles.includes(user?.role)) return true;
  if (activeRoleOnly || isAdminOnly(roles)) return false;
  const assignedRoles = Array.isArray(user?.roles) ? user.roles : [];
  return assignedRoles.some((role) => roles.includes(role));
};

export const actsAsAdmin = (user) => ADMIN_ROLES.includes(user?.role);
