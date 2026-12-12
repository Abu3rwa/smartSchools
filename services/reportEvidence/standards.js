import Standard from '../../models/Standard.js';
import Subject from '../../models/Subject.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import { collectUnitEvidence } from '../curriculumLoop/evidence/collectUnitEvidence.js';
import { currentStatusFor } from '../curriculumLoop/decisions/standardLevelPolicy.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import { startOfDay, endOfDay } from './dateRange.js';

/**
 * Evidence collector for standards mastery.
 *
 * Reads the Academic Excellence engine for the report's student, class,
 * subject and academic year: the same evidence rows and the same level policy
 * the teacher's screen uses. No mastery-record or gradebook-entry query lives
 * here any more, so a family report and the teacher screen cannot disagree.
 */
const toId = (value) => (value ? String(value) : '');

const rowDate = (row) => {
    const date = row?.date ? new Date(row.date) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

// The engine expects a unit-shaped standard list; "all standards" is a unit
// whose single item carries every standard of the subject.
const allStandardsUnit = (standards = []) => ({
    unitKey: '',
    title: '',
    items: [{ standards: standards.map((standard) => ({ standardId: standard.id })) }]
});

const averagePercent = (rows) => {
    const withPct = rows.filter((row) => row.percent !== null && row.percent !== undefined);
    return withPct.length > 0
        ? Math.round(withPct.reduce((sum, row) => sum + Number(row.percent), 0) / withPct.length)
        : null;
};

const emptyResult = () => ({
    source: 'standards',
    available: false,
    recordCount: 0,
    metrics: {},
    facts: [],
    trend: 'insufficient_data'
});

export const createStandardsCollector = ({
    standardsLoader = async ({ schoolId, subjectId }) => Standard.find({ school: schoolId, subject: subjectId })
        .select('_id code name subject masteryThreshold')
        .lean(),
    subjectResolver = async ({ schoolId, classId, academicYear }) => CurriculumMap.distinct('subject', {
        school: schoolId,
        classId,
        academicYear,
        isCurrent: true
    }),
    subjectNameLoader = async ({ schoolId, subjectIds }) => Subject.find({
        school: schoolId,
        _id: { $in: subjectIds }
    }).select('_id name').lean(),
    evidenceLoader = collectUnitEvidence,
    policyLoader = getEffectiveAssessmentPolicy,
    statusFor = currentStatusFor
} = {}) => {
    const loadStandards = async ({ schoolId, subjectIds }) => {
        const lists = await Promise.all(subjectIds.map((subjectId) => standardsLoader({ schoolId, subjectId })));
        const byId = new Map();
        for (const standard of lists.flat()) {
            const id = toId(standard._id || standard.id);
            if (!id) continue;
            byId.set(id, {
                id,
                code: String(standard.code || ''),
                name: String(standard.name || ''),
                masteryThreshold: standard.masteryThreshold,
                subjectId: toId(standard.subject)
            });
        }
        return [...byId.values()];
    };

    const loadEvidence = async ({ schoolId, classId, subjectIds, academicYear, school, studentId, standards }) => {
        const rows = [];
        for (const subjectId of subjectIds) {
            const subjectStandards = standards.filter((standard) => standard.subjectId === toId(subjectId));
            if (subjectStandards.length === 0) continue;
            const evidence = await evidenceLoader({
                schoolId,
                classId,
                subjectId,
                academicYear,
                unit: allStandardsUnit(subjectStandards),
                school,
                studentIds: [studentId]
            });
            rows.push(...(Array.isArray(evidence?.rows) ? evidence.rows : []));
        }
        return rows.filter((row) => toId(row.studentId) === toId(studentId));
    };

    const collect = async ({
        schoolId,
        studentId,
        startDate,
        endDate,
        subjectId,
        classId,
        academicYear,
        school = null
    } = {}) => {
        if (!classId || !academicYear) return emptyResult();

        const subjectIds = subjectId
            ? [toId(subjectId)]
            : (await subjectResolver({ schoolId, classId, academicYear })).map(toId).filter(Boolean);
        if (subjectIds.length === 0) return emptyResult();

        const [standards, subjectNames, policy] = await Promise.all([
            loadStandards({ schoolId, subjectIds }),
            subjectNameLoader({ schoolId, subjectIds }),
            policyLoader(schoolId)
        ]);
        if (standards.length === 0) return emptyResult();

        const rows = await loadEvidence({
            schoolId,
            classId,
            subjectIds,
            academicYear,
            school,
            studentId,
            standards
        });

        // Current level is all-time, exactly like the teacher's screen; the
        // period only decides which answers count as work done in the report.
        const levels = new Map();
        for (const standard of standards) {
            const { status } = statusFor({
                evidenceRows: rows,
                standard: { id: standard.id, masteryThreshold: standard.masteryThreshold },
                policy
            });
            if (status !== 'no_evidence') levels.set(standard.id, status);
        }

        const rangeStart = startOfDay(startDate);
        const rangeEnd = endOfDay(endDate);
        const datedRows = rows.filter((row) => rowDate(row));
        const undatedRows = rows.filter((row) => !rowDate(row));
        const periodRows = datedRows.filter((row) => {
            const date = rowDate(row);
            if (rangeStart && date < rangeStart) return false;
            if (rangeEnd && date > rangeEnd) return false;
            return true;
        });

        const tracked = standards.filter((standard) => levels.has(standard.id));
        if (tracked.length === 0 && periodRows.length === 0 && undatedRows.length === 0) {
            return emptyResult();
        }

        const masteredCount = tracked.filter((standard) => levels.get(standard.id) === 'met').length;
        const needsReviewCount = tracked.filter((standard) => levels.get(standard.id) === 'not_yet').length;
        const insufficientCount = tracked.filter((standard) => levels.get(standard.id) === 'insufficient').length;

        const overallPct = averagePercent(periodRows);

        // Answers come back in source order, which is not necessarily
        // chronological; the trend needs the real order.
        const chronological = [...periodRows].sort((a, b) => rowDate(a) - rowDate(b));
        const half = Math.floor(chronological.length / 2);
        const olderPct = chronological.slice(0, half).filter((row) => row.percent !== null && row.percent !== undefined);
        const newerPct = chronological.slice(half).filter((row) => row.percent !== null && row.percent !== undefined);
        const olderAvg = olderPct.length > 0
            ? olderPct.reduce((sum, row) => sum + Number(row.percent), 0) / olderPct.length
            : null;
        const newerAvg = newerPct.length > 0
            ? newerPct.reduce((sum, row) => sum + Number(row.percent), 0) / newerPct.length
            : null;

        let trend = 'insufficient_data';
        if (chronological.length >= 4 && olderAvg !== null && newerAvg !== null) {
            const diff = newerAvg - olderAvg;
            if (diff > 5) trend = 'improving';
            else if (diff < -5) trend = 'declining';
            else trend = 'stable';
        }

        const nameById = new Map(subjectNames.map((subject) => [toId(subject._id), String(subject.name || '')]));
        const byStandard = {};
        for (const standard of tracked) {
            const entries = periodRows.filter((row) => toId(row.standardId) === standard.id);
            if (entries.length === 0) continue;
            const key = standard.code || standard.id;
            byStandard[key] = {
                code: standard.code || key,
                name: standard.name || 'Unknown',
                subject: nameById.get(standard.subjectId) || standard.subjectId,
                entries,
                averagePct: averagePercent(entries)
            };
        }

        const facts = [];
        if (tracked.length > 0) {
            facts.push(
                `Current mastery (all-time): ${tracked.length} standards tracked. ` +
                `Mastered: ${masteredCount}. Still working on: ${needsReviewCount}. ` +
                `Not enough answers yet: ${insufficientCount}.`
            );
        }
        if (periodRows.length > 0) {
            const avgText = overallPct !== null ? ` Overall average: ${overallPct}%.` : '';
            facts.push(`Practice entries in period: ${periodRows.length}.${avgText}`);
        }
        if (undatedRows.length > 0) {
            facts.push(`Undated entries excluded from period figures: ${undatedRows.length}.`);
        }
        const subjectSet = new Set(
            Object.values(byStandard)
                .map((standard) => standard.subject)
                .filter(Boolean)
                .map(String)
        );
        if (subjectSet.size > 0) {
            facts.push(`Subjects covered: ${[...subjectSet].join(', ')}.`);
        }

        return {
            source: 'standards',
            available: true,
            recordCount: periodRows.length + tracked.length,
            metrics: {
                totalStandards: tracked.length,
                masteredCount,
                needsReviewCount,
                insufficientCount,
                practiceEntries: periodRows.length,
                undatedEntries: undatedRows.length,
                overallPct,
                byStandard
            },
            facts,
            trend
        };
    };

    return { collect };
};

export const { collect } = createStandardsCollector();
