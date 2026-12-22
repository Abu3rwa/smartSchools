import Class from '../../models/Class.js';
import GradebookConfig from '../../models/GradebookConfig.js';

/** The class's year has not ended, so its list is only the students in it now. */
export const stubNoMovedOnStudents = (t) => {
    t.mock.method(Class, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
};

/** The school has no gradebook setup, so semesters follow the month rule. */
export const stubNoGradebookSetup = (t) => {
    t.mock.method(GradebookConfig, 'findOne', () => ({ sort: () => ({ lean: async () => null }) }));
};
