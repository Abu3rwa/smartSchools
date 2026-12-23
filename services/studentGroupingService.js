import mongoose from 'mongoose';
import MasteryRecord from '../models/MasteryRecord.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import StudentGroupingOverride from '../models/StudentGroupingOverride.js';
import GroupingActivityCache from '../models/GroupingActivityCache.js';
import Standard from '../models/Standard.js';
import Student from '../models/Student.js';
import { getActiveSBRScale } from './sbrService.js';
import { connectAi } from '../utils/connectAi.js';
import { CONTENT_RULES } from './aiPromptSafety.js';
import { logAIUsage } from '../utils/aiUsageTracker.js';
import logger from '../utils/logger.js';
import { mapWithConcurrency } from '../utils/concurrency.js';
import { assertCondition } from './curriculum/curriculumErrors.js';
import { unitResultsService } from './curriculumLoop/unitResultsService.js';
import { studentGroupingAccess } from './studentGroupingAccess.js';

const LEVEL_LABELS = {
    advanced: 'Advanced',
    proficient: 'Proficient',
    approaching: 'Approaching',
    below: 'Below Grade Level'
};

const LEVELS_ORDERED = ['below', 'approaching', 'proficient', 'advanced'];

// The Academic Excellence status of a student, as a group on this page.
const GROUP_BY_STATUS = {
    not_yet: 'below',
    approaching: 'approaching',
    met: 'proficient',
    meets: 'proficient',
    exceeds: 'advanced'
};

const SUBJECT_CONCURRENCY = 3;

const ACTIVITY_CACHE_TTL_DAYS = 7;

const LEVEL_VALUE_MAP = {
    advanced: 4,
    proficient: 3,
    approaching: 2,
    below: 1
};

/* ─── Helpers ────────────────────────────────────────────────────────── */

async function getLevelLabels(schoolId) {
    const labels = { ...LEVEL_LABELS };
    try {
        const scale = await getActiveSBRScale(schoolId);
        for (const [levelKey, value] of Object.entries(LEVEL_VALUE_MAP)) {
            const customLabel = String(scale?.levels?.find((level) => Number(level?.value) === value)?.label || '').trim();
            if (customLabel) labels[levelKey] = customLabel;
        }
    } catch (error) {
        logger.warn('Failed to load the school scale for grouping activities, using default level names', {
            schoolId,
            error: error?.message
        });
    }
    return labels;
}

/**
 * Where Academic Excellence puts this student. No group while there is no
 * result, or not enough of one to decide.
 */
export function groupOfCell(cell) {
    const score = cell?.teachingStatus?.rule;
    if (score) return score.state === 'scored' ? GROUP_BY_STATUS[score.status] || '' : '';
    return GROUP_BY_STATUS[cell?.level] || '';
}

const percentOfCell = (cell) => cell?.teachingStatus?.rule?.percent ?? cell?.latest?.percent ?? 0;

async function computeTrendsByStudent({ studentIds, standardId, schoolId, masteryMap }) {
    if (!Array.isArray(studentIds) || studentIds.length === 0) return new Map();

    const toObjectId = (value) => {
        if (!value) return null;
        if (value instanceof mongoose.Types.ObjectId) return value;
        return mongoose.Types.ObjectId.isValid(String(value))
            ? new mongoose.Types.ObjectId(String(value))
            : null;
    };

    const schoolObjectId = toObjectId(schoolId);
    const standardObjectId = toObjectId(standardId);
    const studentObjectIds = studentIds.map(toObjectId).filter(Boolean);

    if (!schoolObjectId || !standardObjectId || studentObjectIds.length === 0) {
        return new Map();
    }

    const groupedAttempts = await PracticeAttempt.aggregate([
        {
            $match: {
                school: schoolObjectId,
                standard: standardObjectId,
                student: { $in: studentObjectIds }
            }
        },
        {
            $sort: {
                student: 1,
                createdAt: -1
            }
        },
        {
            $group: {
                _id: '$student',
                attempts: { $push: '$isCorrect' }
            }
        },
        {
            $project: {
                attempts: { $slice: ['$attempts', 5] }
            }
        }
    ]);

    const trendMap = new Map();

    for (const row of groupedAttempts) {
        const sid = String(row?._id || '');
        const attempts = Array.isArray(row?.attempts) ? row.attempts : [];

        if (!sid || attempts.length < 3) {
            if (sid) trendMap.set(sid, 'stable');
            continue;
        }

        const recentCorrect = attempts.filter(Boolean).length;
        const recentAccuracy = (recentCorrect / attempts.length) * 100;

        const mastery = masteryMap.get(sid);
        if (!mastery || mastery.totalAttemptsAllTime === 0) {
            trendMap.set(sid, 'stable');
            continue;
        }

        const overallAccuracy = (mastery.totalCorrectAllTime / mastery.totalAttemptsAllTime) * 100;
        const diff = recentAccuracy - overallAccuracy;

        if (diff >= 10) {
            trendMap.set(sid, 'improving');
        } else if (diff <= -10) {
            trendMap.set(sid, 'declining');
        } else {
            trendMap.set(sid, 'stable');
        }
    }

    return trendMap;
}

/* ─── Core grouping computation ──────────────────────────────────────── */

async function computeGroups({ req, classId, standardId, academicYear }, { access = studentGroupingAccess, results = unitResultsService } = {}) {
    const { classDoc, subjectId } = await access.loadStandard({ req, classId, standardId });
    const year = academicYear || classDoc.academicYear;
    const { students, cells } = await results.getClassResults({
        req, classId, subjectId, academicYear: year, standardIds: [String(standardId)]
    });
    const groups = buildEmptyGroups();
    if (students.length === 0) return { groups, notStarted: [] };

    const studentIds = students.map((student) => student.id);
    const [masteryRecords, overrides] = await Promise.all([
        MasteryRecord.find({ student: { $in: studentIds }, standard: standardId }).lean(),
        StudentGroupingOverride.find({
            school: req.schoolId, class: classId, standard: standardId, academicYear: year
        }).lean()
    ]);
    const masteryMap = new Map(masteryRecords.map((record) => [String(record.student), record]));
    const trendByStudent = await computeTrendsByStudent({ studentIds, standardId, schoolId: req.schoolId, masteryMap });
    const overrideMap = new Map(overrides
        .filter((override) => !override.expiresAt || override.expiresAt >= new Date())
        .map((override) => [String(override.student), override]));
    const cellByStudent = new Map(cells.map((cell) => [String(cell.studentId), cell]));
    const notStarted = [];

    for (const student of students) {
        const id = String(student.id);
        const cell = cellByStudent.get(id);
        const algorithmLevel = groupOfCell(cell);
        const entry = {
            studentId: student.id,
            name: student.name,
            masteryPercentage: Math.round(percentOfCell(cell)),
            totalAttempts: cell?.evidenceCount || 0,
            trend: trendByStudent.get(id) || 'stable'
        };
        if (!algorithmLevel) {
            notStarted.push(entry);
            continue;
        }
        const override = overrideMap.get(id);
        groups[override?.overrideLevel || algorithmLevel].push({
            ...entry,
            isOverridden: Boolean(override),
            overrideStale: Boolean(override) && override.overrideLevel !== algorithmLevel,
            algorithmLevel
        });
    }

    return { groups, notStarted };
}

function buildEmptyGroups() {
    return {
        advanced: [],
        proficient: [],
        approaching: [],
        below: []
    };
}

/* ─── AI activity suggestions ────────────────────────────────────────── */

async function getActivitiesForLevel({ standardId, level, schoolId, userId, forceRefresh = false }) {
    // Check cache first
    if (!forceRefresh) {
        const cached = await GroupingActivityCache.findOne({
            standard: standardId,
            level,
            expiresAt: { $gt: new Date() }
        }).lean();

        if (cached) return cached.activities;
    }

    // Fetch standard text for prompt
    const standard = await Standard.findById(standardId)
        .select('code name description subject gradeLevel')
        .lean();

    if (!standard) return [];

    const standardLabel = standard.code || standard.name || '';
    const standardText = `${standardLabel}: ${standard.description || ''}`.trim();
    const levelLabel = (await getLevelLabels(schoolId))[level];

    const prompt = `You are an expert K-12 instructional designer helping teachers differentiate instruction.

Given this curriculum standard:
"${standardText}"

Generate exactly 3 differentiated learning activities for students at the "${levelLabel}" level.

${level === 'below' ? 'These students are struggling significantly. Focus on foundational concepts, scaffolded support, and concrete/visual approaches.' : ''}
${level === 'approaching' ? 'These students are close to proficiency. Focus on guided practice, targeted skill-building, and bridging gaps.' : ''}
${level === 'proficient' ? 'These students have solid understanding. Focus on deepening comprehension, application, and peer collaboration.' : ''}
${level === 'advanced' ? 'These students have mastered the basics. Focus on enrichment, higher-order thinking, real-world application, and leadership opportunities.' : ''}

${CONTENT_RULES}

Respond ONLY with a JSON array of exactly 3 objects. No other text, no markdown, no code blocks. Each object must have:
- "title": short activity name (5-8 words)
- "description": 2-3 sentence description of the activity
- "type": one of "hands-on", "collaborative", "independent", "technology", "creative"
- "materials": brief list of needed materials or "none"`;

    try {
        const aiResponse = await connectAi(prompt);

        await logAIUsage({
            model: aiResponse.modelName || 'gpt-5.4-mini',
            feature: 'student_grouping_activities',
            schoolId,
            userId,
            entityType: 'Standard',
            entityId: standardId,
            metadata: { level },
            response: aiResponse
        });

        let activities;
        try {
            const cleanText = aiResponse.text.replace(/```json\n?|```\n?/g, '').trim();
            activities = JSON.parse(cleanText);
        } catch {
            logger.warn('Failed to parse AI activity suggestions, returning empty');
            return [];
        }

        if (!Array.isArray(activities)) return [];

        const validated = activities.slice(0, 3).map((a) => ({
            title: String(a.title || '').slice(0, 200),
            description: String(a.description || '').slice(0, 500),
            type: String(a.type || 'activity').slice(0, 50),
            materials: String(a.materials || 'none').slice(0, 300)
        }));

        // Upsert cache
        const expiresAt = new Date(Date.now() + ACTIVITY_CACHE_TTL_DAYS * 24 * 60 * 60 * 1000);
        await GroupingActivityCache.findOneAndUpdate(
            { standard: standardId, level },
            {
                activities: validated,
                generatedAt: new Date(),
                expiresAt,
                school: schoolId
            },
            { upsert: true, new: true }
        );

        return validated;
    } catch (error) {
        logger.error('Failed to generate activity suggestions:', error);
        return [];
    }
}

/* ─── Overview computation ───────────────────────────────────────────── */

async function computeOverview({ req, classId, academicYear, subjectId }, { access = studentGroupingAccess, results = unitResultsService } = {}) {
    const { classDoc, subjectIds } = await access.loadSubjects({ req, classId, subjectId });
    if (subjectIds.length === 0) return [];

    const [standards, subjectResults] = await Promise.all([
        Standard.find({ school: req.schoolId, subject: { $in: subjectIds }, isActive: true })
            .select('code name description subject gradeLevel')
            .lean(),
        mapWithConcurrency(subjectIds, SUBJECT_CONCURRENCY, (id) => results.getClassResults({
            req, classId, subjectId: id, academicYear: academicYear || classDoc.academicYear
        }))
    ]);
    const totalStudents = subjectResults[0].students.length;
    if (totalStudents === 0) return [];

    const countsByStandard = new Map();
    for (const cell of subjectResults.flatMap((result) => result.cells)) {
        const group = groupOfCell(cell);
        if (!group) continue;
        const key = String(cell.standardId);
        if (!countsByStandard.has(key)) countsByStandard.set(key, { advanced: 0, proficient: 0, approaching: 0, below: 0 });
        countsByStandard.get(key)[group] += 1;
    }

    return standards.map((standard) => {
        const counts = countsByStandard.get(String(standard._id)) || { advanced: 0, proficient: 0, approaching: 0, below: 0 };
        const grouped = Object.values(counts).reduce((sum, count) => sum + count, 0);
        return {
            standardId: standard._id,
            identifier: standard.code || standard.name || '',
            description: standard.description,
            subject: standard.subject,
            counts: { ...counts, notStarted: totalStudents - grouped },
            totalStudents
        };
    });
}

/* ─── Override management ────────────────────────────────────────────── */

async function saveOverride({ req, classId, standardId, studentId, overrideLevel, reason, academicYear }, { access = studentGroupingAccess } = {}) {
    await access.loadStandard({ req, classId, standardId });
    const inClass = await Student.exists({ _id: studentId, school: req.schoolId, currentClass: classId });
    assertCondition(inClass, 404, 'Student not found in this class');

    const key = { school: req.schoolId, class: classId, standard: standardId, student: studentId, academicYear };
    return StudentGroupingOverride.findOneAndUpdate(
        key,
        { ...key, teacher: req.user._id, overrideLevel, reason: reason || '', expiresAt: null },
        { upsert: true, new: true }
    );
}

/* ─── Exports ────────────────────────────────────────────────────────── */

export default {
    computeGroups,
    computeOverview,
    getActivitiesForLevel,
    saveOverride,
    LEVEL_LABELS,
    LEVELS_ORDERED
};
