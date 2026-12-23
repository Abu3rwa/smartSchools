const toId = (value) => (value ? String(value) : '');

/**
 * A class's standard assignments for the year, with the category of each
 * assignment's own standard. The test, practice and quiz sources each keep
 * their own kind from this one list.
 */
export const loadStandardAssignments = async ({ models, schoolId, classId, subjectId, academicYear }) => {
    const assignments = await models.StandardAssignment.find({
        school: schoolId,
        class: classId,
        subject: subjectId,
        academicYear
    })
        .select('_id standard title assignedDate createdAt gradebookCategory generalTest practiceConfig')
        .lean();

    const standardIds = [...new Set(assignments.map((assignment) => toId(assignment.standard)).filter(Boolean))];
    const standards = standardIds.length
        ? await models.Standard.find({ _id: { $in: standardIds }, school: schoolId })
            .select('_id category')
            .lean()
        : [];

    return { assignments, standardById: new Map(standards.map((doc) => [toId(doc._id), doc])) };
};

/** Reads the list the first time a source asks for it, then hands out the same answer. */
export const shareStandardAssignments = (options) => {
    let loading = null;
    return () => {
        loading = loading || loadStandardAssignments(options);
        return loading;
    };
};
