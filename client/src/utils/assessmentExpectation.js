import { isGradedKind } from './assessmentKind.js';

const formatDate = (value, locale) => {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
};

export const buildAssessmentExpectation = (assignment, t, locale = 'en-GB') => {
    const kind = assignment?.assessmentKind;
    const practice = assignment?.practiceConfig || {};
    const parts = [];

    if (kind) {
        parts.push(
            isGradedKind(kind)
                ? t('assessmentExpectation.graded')
                : t('assessmentExpectation.notGraded')
        );
    }

    // The server knows how many questions it will really ask in a practice.
    const progress = assignment?.practiceProgress;
    const questionLimit = Number(progress ? progress.questionCount : practice.questionLimit);
    if (Number.isFinite(questionLimit) && questionLimit > 0) {
        parts.push(t('assessmentExpectation.questions', { value: questionLimit }));
    }

    const timeLimitSeconds = Number(
        assignment?.timeLimitSeconds ?? practice.timeLimitSeconds
    );
    if (Number.isFinite(timeLimitSeconds) && timeLimitSeconds > 0) {
        parts.push(
            t('assessmentExpectation.timeLimit', {
                value: Math.max(1, Math.round(timeLimitSeconds / 60))
            })
        );
    }

    const resultsVisibility =
        assignment?.assessmentConfig?.resultsVisibility || practice.resultsVisibility;
    if (resultsVisibility === 'manual_release') {
        parts.push(t('assessmentExpectation.resultsManual'));
    } else if (resultsVisibility === 'immediate') {
        parts.push(t('assessmentExpectation.resultsImmediate'));
    }

    const due = formatDate(assignment?.dueDate, locale);
    if (due) {
        parts.push(t('assessmentExpectation.due', { date: due }));
    }

    const closes = formatDate(
        assignment?.closesAt || practice.availability?.endAt,
        locale
    );
    // The practice feed reports the same timestamp as due date and close time.
    if (closes && closes !== due) {
        parts.push(t('assessmentExpectation.closes', { date: closes }));
    }

    return parts;
};