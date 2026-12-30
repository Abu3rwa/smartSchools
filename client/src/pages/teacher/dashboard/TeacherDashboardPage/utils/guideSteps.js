// The steps of the teacher guide, in order. Their words are in the
// `teacherGuide` texts under the same keys, and their pictures in GuidePictures.

export const GUIDE_PARTS = ['dashboard', 'support'];

/** The way from first help to finished. A step that names one shows it above its text. */
export const SUPPORT_PATH = ['support', 'explain', 'quiz', 'done'];

export const GUIDE_STEPS = [
    { key: 'day', part: 'dashboard' },
    { key: 'ring', part: 'dashboard' },
    { key: 'counts', part: 'dashboard' },
    { key: 'people', part: 'dashboard' },
    { key: 'skills', part: 'dashboard' },
    { key: 'support', part: 'support', stage: 'support' },
    { key: 'explain', part: 'support', stage: 'explain' },
    { key: 'quiz', part: 'support', stage: 'quiz' },
    { key: 'passed', part: 'support', stage: 'done' },
    // A student who does not pass starts again.
    { key: 'again', part: 'support', stage: 'support' },
    { key: 'rounds', part: 'support', stage: 'done' }
];

export const firstStepOf = (part) => GUIDE_STEPS.findIndex((step) => step.part === part);

/** Before, at or after the current stage, so the path can show how far this step is. */
export const stageState = (stage, current) => {
    const distance = SUPPORT_PATH.indexOf(stage) - SUPPORT_PATH.indexOf(current);
    if (distance === 0) return 'now';
    return distance < 0 ? 'past' : 'next';
};
