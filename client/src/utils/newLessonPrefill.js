const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Address of the lesson plans page with a new lesson already filled in for a class. */
export const buildNewLessonQuery = ({ classId, subjectId, date }) => (
    new URLSearchParams({ newLesson: '1', classId, subjectId, date }).toString()
);

export const readNewLessonParams = (searchParams) => {
    const classId = searchParams.get('classId') || '';
    const subjectId = searchParams.get('subjectId') || '';
    const date = searchParams.get('date') || '';
    const active = searchParams.get('newLesson') === '1' && OBJECT_ID.test(classId) && OBJECT_ID.test(subjectId);
    return {
        active,
        formData: { classId, subjectId, ...(ISO_DAY.test(date) ? { date } : {}) }
    };
};
