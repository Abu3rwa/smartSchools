// SkillPath for a whole school: how each class is doing, and the few rules.
import Class from '../../models/Class.js';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GamePack from '../../models/GamePack.js';
import GameSchoolSetting from '../../models/GameSchoolSetting.js';
import Standard from '../../models/Standard.js';
import Student from '../../models/Student.js';
import { SKILLPATH_SOURCE_KEY } from '../../utils/teachingStatusSettings.js';
import { resolveSchoolAcademicYear } from '../../utils/academicYear.js';
import {
    getSchoolAcademicExcellenceSettings,
    updateSchoolAcademicExcellenceSettings
} from '../academicExcellenceSettingsService.js';
import { fail } from './access.js';
import { ENOUGH_QUESTIONS } from './rules.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { thisWeek } from './schoolWeek.js';

const id = (value) => String(value?._id || value || '');

export const NEXT_STEPS = Object.freeze({
    NOTHING: 'nothing', ADD_QUESTIONS: 'add_questions', NOT_STARTED: 'not_started', NO_PRACTICE: 'no_practice'
});

const nextStepFor = ({ questions, standards, enough, practised, students }) => {
    if (questions === 0) return NEXT_STEPS.NOT_STARTED;
    if (enough < standards) return NEXT_STEPS.ADD_QUESTIONS;
    if (practised === 0 && students > 0) return NEXT_STEPS.NO_PRACTICE;
    return NEXT_STEPS.NOTHING;
};

// The switch and the weight live in the Academic Excellence settings, so the
// two pages can never show different values.
const statusRuleOf = (settings) => ({
    available: settings?.teachingStatus?.useNewScoring === true,
    on: settings?.teachingStatus?.basic?.sources?.[SKILLPATH_SOURCE_KEY] === true,
    weight: settings?.teachingStatus?.advanced?.sourceWeights?.[SKILLPATH_SOURCE_KEY]
});

export const schoolRulesView = async (req, classes) => {
    const [rules, settings, classSettings] = await Promise.all([
        loadSchoolRules(req.schoolId),
        getSchoolAcademicExcellenceSettings(req.schoolId),
        GameClassSetting.find({ school: req.schoolId }).lean()
    ]);
    const settingBy = new Map(classSettings.map((row) => [id(row.class), row]));
    const onFor = classes.filter((classDoc) => leaderboardIsOn({ rules, classDoc, classSetting: settingBy.get(id(classDoc)) || null }));
    return {
        ownGradeOnly: rules.ownGradeOnly,
        classGoal: rules.classGoal,
        leaderboard: onFor.length > 0,
        leaderboardChosen: rules.leaderboard !== null,
        leaderboardClasses: onFor.map((classDoc) => classDoc.name),
        countInStatus: statusRuleOf(settings)
    };
};

const currentClasses = async (req) => {
    const year = req.schoolAcademicYear || resolveSchoolAcademicYear(req.school || {});
    const classes = await Class.find({ school: req.schoolId, isActive: { $ne: false } })
        .select('name section grade academicYear subjects createdAt').lean();
    const current = classes.filter((row) => row.academicYear === year);
    return (current.length > 0 ? current : classes).sort((a, b) => a.grade - b.grade || String(a.name).localeCompare(String(b.name)));
};

export const schoolOverview = async (req) => {
    const classes = await currentClasses(req);
    const classIds = classes.map((row) => row._id);
    const week = await thisWeek();
    const [students, packs, standards, rules] = await Promise.all([
        Student.find({ school: req.schoolId, status: 'active', currentClass: { $in: classIds } }).select('_id currentClass').lean(),
        GamePack.find({ school: req.schoolId, origin: 'publish', status: 'published', classIds: { $in: classIds } })
            .select('classIds subject publishedRevision.items.standardId').lean(),
        Standard.find({ school: req.schoolId, isActive: { $ne: false } }).select('subject gradeLevel category').lean(),
        schoolRulesView(req, classes)
    ]);
    const practised = new Set((await GameAttempt.distinct('student', {
        school: req.schoolId, student: { $in: students.map((row) => row._id) }, answeredAt: { $gte: week.start, $lt: week.end }
    })).map(String));

    return {
        week: { start: week.start, end: week.end },
        enoughQuestions: ENOUGH_QUESTIONS,
        rules,
        classes: classes.map((classDoc) => {
            const own = packs.filter((pack) => (pack.classIds || []).map(String).includes(id(classDoc)));
            const counts = new Map();
            own.forEach((pack) => (pack.publishedRevision?.items || []).forEach((item) => {
                counts.set(id(item.standardId), (counts.get(id(item.standardId)) || 0) + 1);
            }));
            // A subject counts once its teacher has published something in it.
            const subjects = new Set(own.map((pack) => id(pack.subject)));
            const taught = standards.filter((standard) => subjects.has(id(standard.subject)) && Number(standard.gradeLevel) === Number(classDoc.grade)
                && !['general_assessment', 'grammar_assessment'].includes(String(standard.category || '').toLowerCase()));
            const roster = students.filter((student) => id(student.currentClass) === id(classDoc));
            const row = {
                students: roster.length,
                practised: roster.filter((student) => practised.has(id(student))).length,
                questions: [...counts.values()].reduce((total, count) => total + count, 0),
                standards: taught.length,
                enough: taught.filter((standard) => (counts.get(id(standard)) || 0) >= ENOUGH_QUESTIONS).length
            };
            return { _id: id(classDoc), name: classDoc.name, section: classDoc.section || '', grade: classDoc.grade, ...row, next: nextStepFor(row) };
        })
    };
};

export const updateSchoolRules = async (req, body = {}) => {
    const change = {};
    for (const field of ['ownGradeOnly', 'classGoal', 'leaderboard']) {
        if (body[field] === undefined) continue;
        if (typeof body[field] !== 'boolean') fail(400, 'RULE_INVALID', 'Each rule is either on or off.');
        change[field] = body[field];
    }
    const { countInStatus } = body;
    if (countInStatus !== undefined) {
        const settings = await getSchoolAcademicExcellenceSettings(req.schoolId);
        if (!statusRuleOf(settings).available) fail(409, 'NEW_SCORING_OFF', 'Turn on the new teaching status scoring first.');
        const update = {};
        if (typeof countInStatus.on === 'boolean') update.basic = { sources: { [SKILLPATH_SOURCE_KEY]: countInStatus.on } };
        if (countInStatus.weight !== undefined) {
            const weight = Number(countInStatus.weight);
            if (!Number.isFinite(weight) || weight < 0 || weight > 5) fail(400, 'WEIGHT_INVALID', 'The weight goes from 0 to 5.');
            update.advanced = { sourceWeights: { [SKILLPATH_SOURCE_KEY]: weight } };
        }
        if (Object.keys(update).length > 0) {
            await updateSchoolAcademicExcellenceSettings(req.schoolId, { teachingStatus: update }, { updatedBy: req.user?._id || null });
        }
    }
    if (Object.keys(change).length > 0) {
        await GameSchoolSetting.findOneAndUpdate(
            { school: req.schoolId },
            { $set: { ...change, updatedBy: req.user._id } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
    }
    return schoolRulesView(req, await currentClasses(req));
};
