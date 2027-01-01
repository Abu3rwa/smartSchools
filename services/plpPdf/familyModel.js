import PlpAward from '../../models/PlpAward.js';
import PlpEvidence from '../../models/PlpEvidence.js';
import PlpGoal from '../../models/PlpGoal.js';
import PlpTask from '../../models/PlpTask.js';
import { finishLinkedTasks } from '../plpTaskWorkService.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import Standard from '../../models/Standard.js';
import logger from '../../utils/logger.js';
import { withoutAnyCode, withoutCode } from '../../utils/questionQuality.js';
import { familyNoteFilter, isFamilyNote } from '../plpNoteRules.js';
import { getReleasedStatuses } from '../studentSkillsService.js';

// What a family may read, and nothing else. Every query here asks only for
// what the page shows, so a staff note, a problem, a score or a review note
// is never loaded. The template gets this model and never a database row.

const toId = (value) => (value ? String(value._id || value) : '');

const DONE_TASKS = ['completed', 'reviewed'];
const KINDS = { positive_example: 'positive', observation: 'observation', reflection: 'reflection' };
const LEVELS = { not_yet: 'not_yet', approaching: 'almost', met: 'met', meets: 'met', exceeds: 'met' };

export const MAX_SHOWN_NOTES = 3;
// Lengths that keep each part on its page.
export const LIMITS = { note: 320, start: 200, words: 280, awards: 6 };

const segmenter = (language) => new Intl.Segmenter(language, { granularity: 'sentence' });

/** As many whole sentences as fit. Nothing, when even the first one is too long. */
export const wholeSentences = (value, limit, language = 'en') => {
    const source = String(value || '').trim();
    if (source.length <= limit) return source;
    let kept = '';
    for (const { segment } of segmenter(language).segment(source)) {
        if ((kept + segment).trimEnd().length > limit) break;
        kept += segment;
    }
    return kept.trim();
};

/** Notes the family may read, from these records. */
export const loadFamilyNotes = async ({ schoolId, records, period }) => {
    if (!records.length) return [];
    const rows = await PlpEvidence.find({
        school: schoolId,
        plpRecord: { $in: records.map((row) => row._id) },
        ...familyNoteFilter(),
        reviewStatus: { $ne: 'needs_review' },
        // A note that came from a problem or a support plan stays with staff.
        behaviorEntry: null,
        supportCase: null
    }).select('student note traitId type visibility createdAt').sort({ createdAt: -1 }).lean();
    return rows.filter((row) => isFamilyNote(row) && period.includes(row.createdAt));
};

const namesOf = async (Model, schoolId, ids, fields = 'name') => {
    const unique = [...new Set(ids.map(toId).filter(Boolean))];
    const rows = unique.length ? await Model.find({ _id: { $in: unique }, ...(schoolId ? { school: schoolId } : {}) }).select(fields).lean() : [];
    return new Map(rows.map((row) => [toId(row), row]));
};

/** The level of each learning goal, only from results the family may already see. */
const loadLevels = async ({ goals, studentIdOf, scope, statuses }) => {
    const levels = new Map();
    const bySubject = new Map();
    for (const goal of goals) {
        const subjectId = toId(goal.linkedSubjectId);
        if (goal.goalType !== 'academic' || goal.status === 'completed' || !subjectId || !goal.linkedStandardIds?.length) continue;
        bySubject.set(subjectId, [...(bySubject.get(subjectId) || []), goal]);
    }
    await Promise.all([...bySubject].map(async ([subjectId, rows]) => {
        try {
            const found = await statuses({ ...scope, subjectId, studentIds: [...new Set(rows.map(studentIdOf))] });
            for (const goal of rows) {
                const level = LEVELS[found.get(studentIdOf(goal))?.get(toId(goal.linkedStandardIds[0]))];
                if (level) levels.set(toId(goal), level);
            }
        } catch (error) {
            // The goal still shows, without a level.
            logger.warn('plp_family_levels_not_loaded', { subjectId, error: error?.message || String(error) });
        }
    }));
    return levels;
};

const groupBy = (rows, keyOf) => rows.reduce((map, row) => map.set(keyOf(row), [...(map.get(keyOf(row)) || []), row]), new Map());

/**
 * Everything the family pages of these students need, read for the whole
 * group at once. `records` are the records of the chosen time.
 */
export const loadFamilyData = async ({ schoolId, school, classId, academicYear, studentIds, period, now = new Date(), statuses = getReleasedStatuses }) => {
    const { records } = period;
    const recordIds = records.map((row) => row._id);
    const studentOfRecord = new Map(records.map((row) => [toId(row), toId(row.student)]));
    const studentIdOf = (goal) => studentOfRecord.get(toId(goal.plpRecord));
    const [notes, allGoals, awards] = await Promise.all([
        loadFamilyNotes({ schoolId, records, period }),
        recordIds.length ? PlpGoal.find({
            school: schoolId, plpRecord: { $in: recordIds }, status: { $in: ['active', 'completed', 'carried_forward'] }
        }).select('plpRecord goalType title baselineNote milestones.title milestones.status linkedSubjectId linkedStandardIds status createdAt updatedAt')
            .sort({ createdAt: -1 }).lean() : [],
        PlpAward.find({ school: schoolId, academicYear, student: { $in: studentIds }, decision: 'selected' })
            .select('student trait decidedAt').sort({ decidedAt: -1 }).lean()
    ]);
    const goals = allGoals.filter(period.hasGoal);
    if (goals.length) await finishLinkedTasks({ schoolId, filter: { plpGoal: { $in: goals.map((row) => row._id) } } });
    const inPeriod = period.key === 'round' ? roundAwards(records) : (row) => period.includes(row.decidedAt);
    const shownAwards = awards.filter(inPeriod);
    const [tasks, traits, standards, levels] = await Promise.all([
        goals.length ? PlpTask.find({ school: schoolId, plpGoal: { $in: goals.map((row) => row._id) } })
            .select('student plpGoal title status dueDate studentCompletionNote studentComment createdAt updatedAt').sort({ createdAt: 1 }).lean() : [],
        namesOf(PlpTraitConfig, schoolId, [...notes.map((row) => row.traitId), ...shownAwards.map((row) => row.trait)]),
        namesOf(Standard, null, goals.flatMap((row) => row.linkedStandardIds || []), 'name code'),
        loadLevels({
            goals,
            studentIdOf,
            statuses,
            scope: { schoolId, school, classId, academicYear, now, requested: period.key === 'round' ? null : period.key }
        })
    ]);
    return {
        notesOf: groupBy(notes, (row) => toId(row.student)),
        goalsOf: groupBy(goals, studentIdOf),
        tasksOf: groupBy(tasks, (row) => toId(row.student)),
        awardsOf: groupBy(shownAwards, (row) => toId(row.student)),
        traits,
        standards,
        levels
    };
};

/** An award has a day but no round, so a round takes the awards since it began. */
function roundAwards(records) {
    const began = new Map(records.map((row) => [toId(row.student), new Date(row.createdAt || 0)]));
    return (row) => new Date(row.decidedAt) >= (began.get(toId(row.student)) || new Date(8640000000000000));
}

const sentByStudent = (task) => [task.studentCompletionNote, task.studentComment].filter(Boolean).join(' ');

/**
 * The family's two pages for one student, as plain words. `noteIds` are the
 * notes the teacher ticked; without them the newest ones are shown.
 */
export const buildFamilyModel = ({ student, classroom, schoolName, teacherName, period, data, words = {}, noteIds = null, language = 'en', now = new Date() }) => {
    const studentId = toId(student);
    const codes = [...data.standards.values()].map((row) => row.code);
    const clean = (value) => withoutAnyCode(value, codes);
    const short = (value, limit) => wholeSentences(clean(value), limit, language);

    const notes = data.notesOf.get(studentId) || [];
    const counts = notes.reduce((map, row) => {
        const name = data.traits.get(toId(row.traitId))?.name;
        return name ? map.set(name, (map.get(name) || 0) + 1) : map;
    }, new Map());
    const strengths = [...counts].map(([trait, count]) => ({ trait, count }))
        .sort((a, b) => b.count - a.count || a.trait.localeCompare(b.trait)).slice(0, 3);

    const ticked = noteIds && new Set(noteIds.map(String));
    const chosen = (ticked ? notes.filter((row) => ticked.has(toId(row))) : notes)
        .map((row) => ({ kind: KINDS[row.type], text: short(row.note, LIMITS.note), trait: data.traits.get(toId(row.traitId))?.name || '', at: row.createdAt }));
    const saw = chosen.filter((row) => row.text).slice(0, MAX_SHOWN_NOTES);

    const awards = (data.awardsOf.get(studentId) || [])
        .map((row) => ({ trait: data.traits.get(toId(row.trait))?.name || '', at: row.decidedAt })).filter((row) => row.trait);

    const tasks = data.tasksOf.get(studentId) || [];
    const isOpen = (task) => !DONE_TASKS.includes(task.status);
    // The next thing to do: what has the nearest date, then what is oldest.
    const nextTask = (rows) => [...rows].filter((task) => isOpen(task) && task.status !== 'submitted_by_student')
        .sort((a, b) => new Date(a.dueDate || 8640000000000000) - new Date(b.dueDate || 8640000000000000))[0];
    const goalDto = (goalType) => {
        const own = (data.goalsOf.get(studentId) || []).filter((row) => row.goalType === goalType);
        const goal = own.find((row) => row.status === 'active') || own.find((row) => row.status === 'completed') || own[0];
        if (!goal) return null;
        const goalTasks = tasks.filter((task) => toId(task.plpGoal) === toId(goal));
        const steps = goal.milestones || [];
        const isMet = goal.status === 'completed';
        const standard = data.standards.get(toId(goal.linkedStandardIds?.[0]));
        const next = steps.find((step) => step.status === 'pending')?.title || nextTask(goalTasks)?.title || '';
        return {
            title: clean(goal.title) || clean(standard && withoutCode(standard.name, standard.code)),
            skill: standard ? clean(withoutCode(standard.name, standard.code)) : '',
            start: short(goal.baselineNote, LIMITS.start),
            isMet,
            level: goalType === 'academic' ? (isMet ? 'met' : data.levels.get(toId(goal)) || '') : '',
            steps: { done: steps.filter((step) => step.status === 'achieved').length, total: steps.length },
            tasks: { done: goalTasks.filter((task) => !isOpen(task)).length, total: goalTasks.length },
            next: isMet ? '' : clean(next)
        };
    };

    const sent = [...tasks].filter((task) => sentByStudent(task)).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return {
        schoolName,
        student: { name: [student.firstName, student.lastName].filter(Boolean).join(' ') },
        className: classroom.name,
        teacherName,
        period: period.key,
        roundName: period.key === 'round' ? period.records.find((row) => toId(row.student) === studentId)?.cycle?.title || '' : '',
        madeAt: now,
        strengths,
        saw,
        awards: { shown: awards.slice(0, LIMITS.awards), more: Math.max(0, awards.length - LIMITS.awards) },
        character: goalDto('character'),
        learning: goalDto('academic'),
        tasks: { done: tasks.filter((task) => !isOpen(task)).length, total: tasks.length, next: clean(nextTask(tasks)?.title) },
        inMyWords: sent.map((task) => short(sentByStudent(task), LIMITS.words)).find(Boolean) || '',
        message: clean(words.message),
        homeHelp: clean(words.homeHelp),
        // For the teacher, never printed: ticked notes that could not be shown whole.
        notShown: ticked ? chosen.filter((row) => !row.text).length : 0
    };
};
