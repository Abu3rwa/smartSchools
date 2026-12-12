/**
 * D1: a few plain sentences per unit, made by fixed EN/AR templates from the
 * unit-results engine's own counts. Nothing here recalculates a level: the
 * caller passes `standardSummaries` and a support tally that came from the
 * evidence engine. A missing number is never softened into progress.
 */

const MAX_STANDARD_LINES = 4;

const AUTHORED = {
    en: {
        headline: (values) => `In “${values.unit}”, ${values.withAnswers} of ${values.total} standards have answers so far.`,
        standardMixed: (values) => `${values.code}: ${values.met} of ${values.assessed} students have met it; ${values.notYet} ${values.notYet === 1 ? 'is' : 'are'} still working on it.`,
        standardAllMet: (values) => `${values.code}: all ${values.assessed} students with answers have met it.`,
        noAnswersAtAll: 'No standard has answers in this unit yet.',
        support: (values) => `Support rounds: ${values.rounds}. Students supported: ${values.supported}. Met after support: ${values.metAfter}. Still working on it: ${values.still}. No new answers yet: ${values.noNew}.`,
        noSupport: 'No support rounds ran in this unit yet.',
        noAnswerStandards: (values) => `${values.n} ${values.n === 1 ? 'standard has' : 'standards have'} no answers yet.`,
        insufficientStandards: (values) => `${values.n} ${values.n === 1 ? 'standard has' : 'standards have'} some answers but not enough yet.`
    },
    ar: {
        headline: (values) => `في «${values.unit}»، عدد المعايير التي لديها إجابات: ${values.withAnswers} من ${values.total}.`,
        standardMixed: (values) => `${values.code}: أتقنه ${values.met} من ${values.assessed}، وما زال ${values.notYet} يعملون عليه.`,
        standardAllMet: (values) => `${values.code}: أتقنه جميع الطلاب الذين لديهم إجابات (${values.assessed}).`,
        noAnswersAtAll: 'لا يوجد معيار لديه إجابات في هذه الوحدة بعد.',
        support: (values) => `جولات الدعم: ${values.rounds}. الطلاب الذين تلقوا دعمًا: ${values.supported}. أتقنه بعد الدعم: ${values.metAfter}. ما زال يعملون عليه: ${values.still}. لا توجد إجابات جديدة بعد: ${values.noNew}.`,
        noSupport: 'لم تُسجَّل جولات دعم في هذه الوحدة بعد.',
        noAnswerStandards: (values) => `معايير بلا إجابات بعد: ${values.n}.`,
        insufficientStandards: (values) => `معايير لديها بعض الإجابات لكن ليس بما يكفي بعد: ${values.n}.`
    }
};

const countValue = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

const assessedOf = (summary = {}) => countValue(summary.met) + countValue(summary.notYet);

const standardOrder = (a, b) => {
    if (a.standard.isPriority !== b.standard.isPriority) return a.standard.isPriority ? -1 : 1;
    if (a.summary.notYet !== b.summary.notYet) return countValue(b.summary.notYet) - countValue(a.summary.notYet);
    return countValue(b.summary.met) - countValue(a.summary.met);
};

export const buildClassSummary = ({
    lang = 'en',
    unitTitle = '',
    students = [],
    standards = [],
    standardSummaries = [],
    support = {}
} = {}) => {
    const table = AUTHORED[lang === 'ar' ? 'ar' : 'en'];
    const summaryById = new Map(
        (Array.isArray(standardSummaries) ? standardSummaries : [])
            .map((summary) => [String(summary.standardId), summary])
    );
    const rows = (Array.isArray(standards) ? standards : []).map((standard) => ({
        standard,
        summary: summaryById.get(String(standard.id)) || {}
    }));

    const withAnswers = rows.filter((row) => assessedOf(row.summary) > 0);
    const noAnswerStandards = rows.filter((row) => (
        countValue(row.summary.noEvidence) > 0 && assessedOf(row.summary) === 0
    )).length;
    const insufficientStandards = rows.filter((row) => countValue(row.summary.insufficient) > 0).length;

    const sentences = [{
        id: 'headline',
        text: table.headline({
            unit: String(unitTitle || ''),
            withAnswers: withAnswers.length,
            total: rows.length
        })
    }];

    if (withAnswers.length === 0) {
        sentences.push({ id: 'no_answers', text: table.noAnswersAtAll });
    }

    const highlighted = [...withAnswers].sort(standardOrder).slice(0, MAX_STANDARD_LINES);
    for (const row of highlighted) {
        const met = countValue(row.summary.met);
        const notYet = countValue(row.summary.notYet);
        const assessed = met + notYet;
        sentences.push({
            id: `standard_${String(row.standard.id)}`,
            text: notYet > 0
                ? table.standardMixed({ code: row.standard.code || '', met, assessed, notYet })
                : table.standardAllMet({ code: row.standard.code || '', assessed })
        });
    }

    const rounds = countValue(support.rounds);
    if (rounds > 0) {
        sentences.push({
            id: 'support',
            text: table.support({
                rounds,
                supported: countValue(support.supported),
                metAfter: countValue(support.metAfter),
                still: countValue(support.still),
                noNew: countValue(support.noNew)
            })
        });
    } else {
        sentences.push({ id: 'support', text: table.noSupport });
    }

    if (noAnswerStandards > 0) {
        sentences.push({ id: 'no_answer_standards', text: table.noAnswerStandards({ n: noAnswerStandards }) });
    }
    if (insufficientStandards > 0) {
        sentences.push({ id: 'insufficient_standards', text: table.insufficientStandards({ n: insufficientStandards }) });
    }

    return {
        sentences,
        text: sentences.map((sentence) => sentence.text).join('\n'),
        totals: {
            students: Array.isArray(students) ? students.length : 0,
            standards: rows.length,
            standardsWithAnswers: withAnswers.length,
            noAnswerStandards,
            insufficientStandards
        }
    };
};
