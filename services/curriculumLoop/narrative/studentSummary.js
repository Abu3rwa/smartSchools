/**
 * D2: one student × unit summary in three short parts. Strong in and Working
 * on come only from the engine's cells; help lines come from support cycles
 * with their honest outcome; the next step is the teacher's saved line or an
 * authored phrase-bank sentence. No student name ever enters a sentence.
 */

import { nextStepOptions } from './phraseBank.js';

const AUTHORED = {
    en: {
        strongIn: (codes) => (codes.length ? `Met: ${codes}.` : 'No standard has been met yet in this unit.'),
        workingOn: (codes) => `Still working on: ${codes}.`,
        noWorkingOn: 'No standard is still waiting on new answers.',
        waiting: (codes) => `Not enough answers yet for: ${codes}.`
    },
    ar: {
        strongIn: (codes) => (codes.length ? `أتقن: ${codes}.` : 'لم يُتقن أي معيار في هذه الوحدة بعد.'),
        workingOn: (codes) => `ما زال يعمل على: ${codes}.`,
        noWorkingOn: 'لا يوجد معيار ينتظر إجابات جديدة.',
        waiting: (codes) => `لا توجد إجابات كافية بعد لـ: ${codes}.`
    }
};

const toCodes = (standards = [], cells = [], levels = []) => {
    const byStandard = new Map((Array.isArray(cells) ? cells : []).map((cell) => [String(cell.standardId), cell]));
    return (Array.isArray(standards) ? standards : [])
        .filter((standard) => levels.includes(byStandard.get(String(standard.id))?.level))
        .map((standard) => String(standard.code || '').trim())
        .filter(Boolean);
};

const joinCodes = (codes) => codes.slice(0, 4).join(', ');

export const buildStudentSummary = ({
    lang = 'en',
    studentId,
    standards = [],
    cells = [],
    helpLines = [],
    saved = null
} = {}) => {
    const table = AUTHORED[lang === 'ar' ? 'ar' : 'en'];
    const studentCells = (Array.isArray(cells) ? cells : [])
        .filter((cell) => String(cell.studentId) === String(studentId));

    const strongCodes = toCodes(standards, studentCells, ['met']);
    const workingCodes = toCodes(standards, studentCells, ['not_yet']);
    const waitingCodes = toCodes(standards, studentCells, ['insufficient']);

    const strongIn = {
        codes: strongCodes,
        text: table.strongIn(joinCodes(strongCodes))
    };

    const workingOn = {
        codes: workingCodes,
        waitingCodes,
        text: workingCodes.length ? table.workingOn(joinCodes(workingCodes)) : table.noWorkingOn,
        waitingText: waitingCodes.length ? table.waiting(joinCodes(waitingCodes)) : '',
        help: Array.isArray(helpLines) ? helpLines : []
    };

    const options = nextStepOptions({
        lang,
        workingOnCodes: workingCodes,
        waitingCodes,
        strongCodes
    });
    const savedText = String(saved?.nextStep || '').trim();
    const phrase = options[0];
    const nextStep = savedText
        ? { text: savedText, source: 'teacher', phraseKey: String(saved?.phraseKey || '') }
        : { text: phrase.text, source: 'phrase', phraseKey: phrase.key };

    return {
        studentId: String(studentId),
        strongIn,
        workingOn,
        nextStep,
        nextStepOptions: options
    };
};

export default buildStudentSummary;
