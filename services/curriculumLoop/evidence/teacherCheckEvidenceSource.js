import { createEvidenceRow } from './evidenceRow.js';
import StandardTeacherCheck from '../../../models/StandardTeacherCheck.js';

const toId = (value) => (value ? String(value) : '');

// A whole-standard teacher judgement is one professional observation, so it
// counts as a full instructional data point rather than a single item.
const WHOLE_STANDARD_POINTS = 3;

/**
 * Teacher quick scores (C5): a 0–4 judgement the teacher records for one
 * student × standard. Each check is its own source row. Unless the teacher
 * opted it into the year level, it is formative teaching-status evidence.
 */
export const createTeacherCheckEvidenceSource = ({
    models = { StandardTeacherCheck }
} = {}) => {
    const collect = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        standardIds = [],
        studentIds = []
    }) => {
        const standardIdSet = new Set(standardIds.map(toId).filter(Boolean));
        const studentIdSet = new Set(studentIds.map(toId).filter(Boolean));
        if (standardIdSet.size === 0 || studentIdSet.size === 0) {
            return { rows: [], sources: [] };
        }

        const docs = await models.StandardTeacherCheck.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: { $in: [...standardIdSet] },
            student: { $in: [...studentIdSet] }
        })
            .select('_id student standard score countsYear updatedAt createdAt')
            .lean();

        const rows = [];
        const sourceByStandard = new Map();
        for (const doc of docs) {
            const studentId = toId(doc.student);
            const standardId = toId(doc.standard);
            if (!studentIdSet.has(studentId) || !standardIdSet.has(standardId)) continue;

            const score = Number(doc.score);
            const date = doc.updatedAt || doc.createdAt || new Date();
            const countsYear = doc.countsYear === true;

            rows.push(createEvidenceRow({
                studentId,
                standardId,
                sourceType: 'teacher_check',
                sourceId: toId(doc._id),
                date,
                percent: Math.max(0, Math.min(100, score * 25)),
                scale4: Math.max(0, Math.min(4, score)),
                precision: 'whole_assessment',
                purpose: countsYear ? 'summative' : 'formative',
                teachingOnly: !countsYear,
                scoredPoints: WHOLE_STANDARD_POINTS
            }));

            // The source list groups teacher checks by standard: one entry per
            // standard, dated by its latest check, so a class set of checks is
            // not thirty identical rows.
            const previous = sourceByStandard.get(standardId);
            const when = new Date(date).getTime();
            if (!previous || when > previous.when) {
                sourceByStandard.set(standardId, {
                    sourceType: 'teacher_check',
                    sourceId: standardId,
                    title: '',
                    date,
                    when
                });
            }
        }

        const sources = [...sourceByStandard.values()]
            .sort((a, b) => b.when - a.when)
            .map((entry) => ({
                sourceType: entry.sourceType,
                sourceId: entry.sourceId,
                title: entry.title,
                date: entry.date
            }));

        return { rows, sources };
    };

    return { collect };
};

export const teacherCheckEvidenceSource = createTeacherCheckEvidenceSource();

export default teacherCheckEvidenceSource;
