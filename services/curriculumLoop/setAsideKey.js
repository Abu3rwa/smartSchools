// Identity of one answer set inside one student's standard history. JSON keeps
// ids that contain separators from ever colliding.
export const setAsideKeyOf = (fields = {}) => JSON.stringify([
    String(fields.studentId || ''),
    String(fields.standardId || ''),
    String(fields.sourceType || ''),
    String(fields.sourceId || '')
]);

export default setAsideKeyOf;
