// Practice a teacher sent with Give practice. It stays a StandardAssignment
// and is done in the usual practice player; SkillPath only points to it.
import ReteachCycle from '../../models/ReteachCycle.js';
import Standard from '../../models/Standard.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import { withoutCode } from '../../utils/questionQuality.js';
import { loadPracticeProgress } from '../practicePlan.js';
import { studentSkillName } from './skillNames.js';

const SHOWN = 5;

export const loadTeacherPractice = async ({ schoolId, studentId, classIds, now = new Date() }) => {
    const rounds = await ReteachCycle.find({
        school: schoolId, class: { $in: classIds }, status: { $ne: 'undone' }, 'actions.type': 'practice'
    }).select('actions').sort({ createdAt: -1 }).limit(100).lean();
    const ids = rounds.flatMap((round) => round.actions || []).filter((action) => action.type === 'practice').map((action) => action.refId);
    if (ids.length === 0) return [];
    const rows = await StandardAssignment.find({
        _id: { $in: ids }, school: schoolId, students: studentId, isActive: { $ne: false }, 'questionWorkflow.status': 'published'
    }).select('title standard subject dueDate createdAt practiceConfig').sort({ createdAt: -1 }).lean();
    const open = rows.filter((row) => {
        const endAt = row.practiceConfig?.availability?.endAt;
        return !endAt || new Date(endAt) > now;
    });
    if (open.length === 0) return [];
    const standards = await Standard.find({ _id: { $in: open.map((row) => row.standard) } }).select('code name description').lean();
    const standardBy = new Map(standards.map((standard) => [String(standard._id), standard]));
    const progress = await loadPracticeProgress({
        schoolId,
        studentId,
        practices: open.map((row) => ({
            id: row._id,
            questionLimit: row.practiceConfig?.questionLimit,
            standardCode: standardBy.get(String(row.standard))?.code
        }))
    });
    return open.map((row) => {
        const standard = standardBy.get(String(row.standard));
        const done = progress.get(String(row._id)) || {};
        return {
            _id: String(row._id),
            title: studentSkillName(standard) || withoutCode(row.title, standard?.code),
            dueDate: row.dueDate || null,
            questions: done.questionCount || row.practiceConfig?.questionLimit || null,
            answered: done.answered || 0,
            isComplete: Boolean(done.isComplete)
        };
    }).filter((row) => !row.isComplete).slice(0, SHOWN);
};
