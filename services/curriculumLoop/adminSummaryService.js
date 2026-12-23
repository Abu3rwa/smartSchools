import Class from '../../models/Class.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import { unitResultsService } from './unitResultsService.js';
import { resolveRequestedAcademicYear } from '../../utils/academicYear.js';
import { mapWithConcurrency } from '../../utils/concurrency.js';
import logger from '../../utils/logger.js';
import { applyDepartmentScope } from '../../helpers/departmentScope.js';

const toId = (value) => (value ? String(value._id || value) : '');

const scopeKey = (classId, subjectId) => `${toId(classId)}:${toId(subjectId)}`;

// A standard counts as met when every assessed student is at met: at least one
// met and nobody not-yet. Insufficient-evidence students do not contradict it.
const metStandardCount = (summaries = []) => summaries.filter(
    (summary) => (summary.notYet || 0) === 0 && (summary.met || 0) > 0
).length;

export const createAdminSummaryService = ({
    classModel = Class,
    mapModel = CurriculumMap,
    cycleModel = ReteachCycle,
    engine = unitResultsService,
    resolveYear = resolveRequestedAcademicYear,
    concurrency = 4
} = {}) => {
    /**
     * One class and subject. A subject this person may not see is left out, and
     * one that fails is marked, so neither takes the whole page down.
     */
    const loadPair = async ({ req, pair, year, viewPeriod }) => {
        try {
            return await engine.getClassResults({
                req,
                classId: pair.classId,
                subjectId: pair.subjectId,
                academicYear: year,
                ...(viewPeriod ? { viewPeriod } : {})
            });
        } catch (error) {
            if (error?.statusCode === 403) return { hidden: true };
            logger.error('admin_summary_pair_failed', {
                classId: pair.classId, subjectId: pair.subjectId, error: error?.message || String(error)
            });
            return { error };
        }
    };

    const getSummary = async ({ req, academicYear, viewPeriod = null }) => {
        const year = resolveYear(academicYear, req.school);

        // Classes are switched off when their year ends, so a past year includes them.
        const isPastYear = Boolean(req.schoolAcademicYear) && year < req.schoolAcademicYear;
        const classQuery = { school: req.schoolId, academicYear: year, ...(isPastYear ? {} : { isActive: true }) };
        applyDepartmentScope(classQuery, req.departmentId);
        const classes = await classModel.find(classQuery)
            .select('name grade section subjects.subject')
            .populate('subjects.subject', 'name code')
            .sort({ grade: 1, section: 1, name: 1 })
            .lean();

        const classIds = classes.map((cls) => cls._id);
        const pairs = [];
        for (const cls of classes) {
            const seenSubjects = new Set();
            for (const entry of Array.isArray(cls.subjects) ? cls.subjects : []) {
                const subject = entry?.subject;
                const subjectId = toId(subject?._id);
                if (!subjectId || seenSubjects.has(subjectId)) continue;
                seenSubjects.add(subjectId);
                pairs.push({
                    classId: toId(cls._id),
                    subjectId,
                    subjectName: String(subject.name || subject.code || '')
                });
            }
        }

        if (pairs.length === 0) {
            return {
                academicYear: year,
                classes: classes.map((cls) => ({
                    classId: toId(cls._id),
                    className: String(cls.name || ''),
                    grade: cls.grade,
                    section: String(cls.section || ''),
                    hasEvidence: false,
                    subjects: []
                })),
                totals: { classes: classes.length, classSubjects: 0, withEvidence: 0, withoutEvidence: 0, classesWithoutEvidence: classes.length }
            };
        }

        const subjectIds = [...new Set(pairs.map((pair) => pair.subjectId))];

        const mapQuery = {
            school: req.schoolId,
            academicYear: year,
            isCurrent: true,
            classId: { $in: classIds },
            subject: { $in: subjectIds }
        };
        applyDepartmentScope(mapQuery, req.departmentId);

        const [pairResults, maps, openCycles] = await Promise.all([
            // One evidence pass per class + subject; the bound keeps a large
            // school from opening every source query at once.
            mapWithConcurrency(pairs, concurrency, (pair) => loadPair({ req, pair, year, viewPeriod })),
            mapModel.find(mapQuery)
                .select('classId subject currentUnitKey sections.unitKey sections.title')
                .lean(),
            cycleModel.find({
                school: req.schoolId,
                academicYear: year,
                status: 'open',
                // A saved plan with nothing sent is not support yet.
                'actions.0': { $exists: true },
                class: { $in: classIds },
                subject: { $in: subjectIds }
            })
                .select('class subject decision')
                .lean()
        ]);

        if (pairResults.every((result) => result?.error)) throw pairResults[0].error;

        const currentUnitByScope = new Map();
        for (const map of maps) {
            const currentUnitKey = String(map.currentUnitKey || '');
            const section = (Array.isArray(map.sections) ? map.sections : [])
                .find((candidate) => String(candidate.unitKey || '') === currentUnitKey);
            currentUnitByScope.set(scopeKey(map.classId, map.subject), {
                currentUnitKey,
                currentUnitTitle: String(section?.title || '')
            });
        }

        const cycleCountsByScope = new Map();
        for (const cycle of openCycles) {
            const key = scopeKey(cycle.class, cycle.subject);
            const counts = cycleCountsByScope.get(key) || { openReteach: 0, openSupport: 0 };
            if (cycle.decision === 'whole_class') counts.openReteach += 1;
            else if (cycle.decision === 'individual' || cycle.decision === 'small_group') counts.openSupport += 1;
            cycleCountsByScope.set(key, counts);
        }

        const rowsByClass = new Map(classes.map((cls) => [toId(cls._id), {
            classId: toId(cls._id),
            className: String(cls.name || ''),
            grade: cls.grade,
            section: String(cls.section || ''),
            hasEvidence: false,
            subjects: []
        }]));

        pairs.forEach((pair, index) => {
            if (pairResults[index]?.hidden) return;
            const summaries = Array.isArray(pairResults[index]?.standardSummaries)
                ? pairResults[index].standardSummaries
                : [];
            const evidencedStandards = summaries.length;
            const metStandards = metStandardCount(summaries);
            const hasEvidence = evidencedStandards > 0;
            const unit = currentUnitByScope.get(scopeKey(pair.classId, pair.subjectId)) || {
                currentUnitKey: '',
                currentUnitTitle: ''
            };
            const cycleCounts = cycleCountsByScope.get(scopeKey(pair.classId, pair.subjectId)) || {
                openReteach: 0,
                openSupport: 0
            };

            const classRow = rowsByClass.get(pair.classId);
            classRow.subjects.push({
                subjectId: pair.subjectId,
                subjectName: pair.subjectName,
                hasEvidence,
                ...(pairResults[index]?.error ? { unavailable: true } : {}),
                evidencedStandards,
                metStandards,
                metPercent: hasEvidence ? Math.round((metStandards / evidencedStandards) * 100) : 0,
                currentUnitKey: unit.currentUnitKey,
                currentUnitTitle: unit.currentUnitTitle,
                openReteach: cycleCounts.openReteach,
                openSupport: cycleCounts.openSupport
            });
            if (hasEvidence) classRow.hasEvidence = true;
        });

        const hiddenClassIds = new Set(pairs.filter((_, index) => pairResults[index]?.hidden).map((pair) => pair.classId));
        const classRows = classes.map((cls) => rowsByClass.get(toId(cls._id)))
            .filter((classRow) => classRow.subjects.length > 0 || !hiddenClassIds.has(classRow.classId));
        const subjectRows = classRows.flatMap((classRow) => classRow.subjects);
        const withEvidence = subjectRows.filter((row) => row.hasEvidence).length;

        return {
            academicYear: year,
            // Every class resolves to the same period unless a grade or subject overrides the default.
            period: pairResults.find((result) => result?.period)?.period || null,
            classes: classRows,
            totals: {
                classes: classRows.length,
                classSubjects: subjectRows.length,
                withEvidence,
                // One that could not be read is not known to be without evidence.
                withoutEvidence: subjectRows.filter((row) => !row.hasEvidence && !row.unavailable).length,
                classesWithoutEvidence: classRows.filter((classRow) => (
                    !classRow.hasEvidence && !classRow.subjects.some((row) => row.unavailable)
                )).length
            }
        };
    };

    return { getSummary };
};

export const adminSummaryService = createAdminSummaryService();

export default adminSummaryService;
