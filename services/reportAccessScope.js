// req.user.school is populated by auth middleware, so compare by _id.
export const userSchoolId = (user) => (user.school?._id || user.school)?.toString();
// Refs may arrive as ObjectId or populated doc depending on the query path.
export const refId = (ref) => (ref?._id || ref)?.toString();

export const ADMIN_ROLES = ["admin", "super_admin"];
// Same policy as authorize() for admin-only routes: `roles` powers role
// switching, so a teacher-mode account keeps teacher rights even when it also
// lists admin.
export const userIsAdmin = (user) => ADMIN_ROLES.includes(user.role);
