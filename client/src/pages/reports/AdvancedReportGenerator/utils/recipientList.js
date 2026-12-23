const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const FAMILY_ROLES = ['mother', 'father', 'guardian', 'student'];

const addressesOf = (student, role) => {
  const parents = student?.parentInfo || {};
  if (role === 'student') return [student?.studentEmail, student?.email];
  return [parents[`${role}Email`]];
};

/**
 * Who a report would be emailed to, before a draft exists. Mirrors
 * emailService.prepareRecipientList on the server (a parity test compares the
 * two): roles first, then one message per address. `missing` lists the ticked
 * family roles that have no address on the student's record.
 */
export const plannedRecipients = ({ student, recipients, teacher }) => {
  const byEmail = new Map();
  const missing = [];
  const add = (email, type, name) => {
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, { email, type, name: String(name || '').trim() });
      return;
    }
    if (!existing.name && name) existing.name = String(name).trim();
    if (existing.type === 'student' && type !== 'student') existing.type = type;
  };

  const studentName = `${student?.firstName || ''} ${student?.lastName || ''}`.trim();
  for (const role of FAMILY_ROLES) {
    if (recipients?.[role] === false) continue;
    const emails = addressesOf(student, role).map(normalizeEmail).filter(Boolean);
    if (!emails.length) missing.push(role);
    const name = role === 'student' ? studentName : student?.parentInfo?.[`${role}Name`];
    emails.forEach((email) => add(email, role, name));
  }

  const teacherEmail = normalizeEmail(teacher?.email);
  if (recipients?.teacher && teacherEmail) {
    add(teacherEmail, 'teacher', `${teacher.firstName || ''} ${teacher.lastName || ''}`.trim());
  }
  return { list: [...byEmail.values()], missing };
};

export const sameRecipients = (a, b) =>
  [...FAMILY_ROLES, 'teacher'].every((role) => Boolean(a?.[role]) === Boolean(b?.[role]));
