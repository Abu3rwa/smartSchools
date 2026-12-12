/**
 * The one family-safe wording for "help given" on a student summary. Decisions
 * inside support cycles get a plain label; the honest outcome comes from
 * buildCycleOutcomes, never from a re-read of the student's counts.
 */

import { SUPPORT_OUTCOMES } from '../decisions/supportOutcome.js';

const DECISIONS = {
    en: {
        connector: 'in',
        individual: 'Individual support',
        small_group: 'Small-group support',
        whole_class: 'Whole-class reteach',
        support: 'Support'
    },
    ar: {
        connector: 'في',
        individual: 'دعم فردي',
        small_group: 'دعم جماعي',
        whole_class: 'إعادة تدريس للصف',
        support: 'دعم'
    }
};

const OUTCOMES = {
    en: {
        [SUPPORT_OUTCOMES.MET_AFTER_SUPPORT]: 'met it after support',
        [SUPPORT_OUTCOMES.STILL_NOT_YET]: 'still working on it',
        [SUPPORT_OUTCOMES.PRACTICE_NOT_DONE]: 'practice not completed yet',
        [SUPPORT_OUTCOMES.NO_NEW_EVIDENCE]: 'no new answers yet'
    },
    ar: {
        [SUPPORT_OUTCOMES.MET_AFTER_SUPPORT]: 'أتقنه بعد الدعم',
        [SUPPORT_OUTCOMES.STILL_NOT_YET]: 'ما زال يعمل عليه',
        [SUPPORT_OUTCOMES.PRACTICE_NOT_DONE]: 'لم يكمل التدريب بعد',
        [SUPPORT_OUTCOMES.NO_NEW_EVIDENCE]: 'لا توجد إجابات جديدة بعد'
    }
};

export const supportHelpLine = ({ lang = 'en', decision, code = '', outcome } = {}) => {
    const table = lang === 'ar' ? 'ar' : 'en';
    const label = DECISIONS[table][decision] || DECISIONS[table].support;
    const result = OUTCOMES[table][outcome] || OUTCOMES[table][SUPPORT_OUTCOMES.NO_NEW_EVIDENCE];
    return `${label} ${DECISIONS[table].connector} ${code}: ${result}.`;
};
