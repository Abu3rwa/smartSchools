import { createEvidenceRow, computePercent } from './evidenceRow.js';
import { gradebookMarksEnabled } from './evidenceSettings.js';
import AssessmentStandardMap from '../../../models/AssessmentStandardMap.js';
import AssessmentStandardScore from '../../../models/AssessmentStandardScore.js';
import Grade from '../../../models/Grade.js';

const toId = (value) => (value ? String(value) : '');
const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const quizTitle = (row = {}) => String(row.title || row.category || row.gradeType || '');

// One tag → standard_section; several tags with per-standard points →
// standard_section; several tags without points → whole_assessment.
const precisionFor = (tags = []) => {
    if (tags.length <= 1) return 'standard_section';
    const allPoints = tags.every((tag) => toNumber(tag?.maxPoints) > 0);
    return allPoints ? 'standard_section' : 'whole_assessment';
};

export const createGradebookEvidenceSource = ({
    models = { AssessmentStandardMap, AssessmentStandardScore, Grade }
} = {}) => {
    const collect = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        standardIds = [],
        studentIds = [],
        evidence = null
    }) => {
        // Q4: raw gradebook marks are off unless the school turns them on; the
        // quiz/test evidence pipeline already covers tagged assessments.
        if (!gradebookMarksEnabled(evidence)) return { rows: [], sources: [] };

        const standardIdSet = new Set(standardIds.map(toId).filter(Boolean));
        const studentIdSet = new Set(studentIds.map(toId).filter(Boolean));
        if (standardIdSet.size === 0 || studentIdSet.size === 0) {
            return { rows: [], sources: [] };
        }

        const maps = await models.AssessmentStandardMap.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            'standards.standard': { $in: [...standardIdSet] }
        })
            .select('assessmentGroupId standards')
            .lean();

        const mapByGroup = new Map();
        for (const map of maps) {
            const tags = (Array.isArray(map.standards) ? map.standards : [])
                .filter((tag) => standardIdSet.has(toId(tag?.standard)));
            if (tags.length === 0) continue;
            mapByGroup.set(toId(map.assessmentGroupId), {
                assessmentGroupId: toId(map.assessmentGroupId),
                allTags: (Array.isArray(map.standards) ? map.standards : []).filter((tag) => tag?.standard),
                unitTags: tags
            });
        }

        if (mapByGroup.size === 0) return { rows: [], sources: [] };

        const groupIds = [...mapByGroup.keys()];

        const [grades, scoreDocs] = await Promise.all([
            models.Grade.find({
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                assessmentGroupId: { $in: groupIds },
                student: { $in: [...studentIdSet] }
            })
                .select('assessmentGroupId student date marks maxMarks title category gradeType')
                .lean(),
            models.AssessmentStandardScore.find({
                school: schoolId,
                assessmentGroupId: { $in: groupIds },
                student: { $in: [...studentIdSet] }
            })
                .select('assessmentGroupId student scores')
                .lean()
        ]);

        // Latest row per student per quiz; the newest date wins.
        const latestRow = new Map();
        const groupDate = new Map();
        for (const row of grades) {
            const groupId = toId(row.assessmentGroupId);
            if (!mapByGroup.has(groupId)) continue;
            if (!studentIdSet.has(toId(row.student))) continue;
            const marks = toNumber(row.marks);
            const max = toNumber(row.maxMarks);
            if (marks === null || max === null || max <= 0) continue;

            const rowDate = new Date(row.date || 0).getTime();
            const key = `${groupId}:${toId(row.student)}`;
            const existing = latestRow.get(key);
            if (!existing || rowDate >= existing.rowDate) {
                latestRow.set(key, { row, rowDate, marks, max });
            }
            if (!groupDate.has(groupId) || rowDate > groupDate.get(groupId)) {
                groupDate.set(groupId, rowDate);
            }
        }

        const scoresByStudentGroup = new Map();
        for (const doc of scoreDocs) {
            const groupId = toId(doc.assessmentGroupId);
            const studentId = toId(doc.student);
            const byStandard = new Map();
            for (const entry of Array.isArray(doc.scores) ? doc.scores : []) {
                byStandard.set(toId(entry?.standard), toNumber(entry?.points));
            }
            scoresByStudentGroup.set(`${groupId}:${studentId}`, byStandard);
        }

        const rows = [];
        const usedGroups = new Set();

        for (const [key, { row, marks, max }] of latestRow.entries()) {
            const groupId = toId(row.assessmentGroupId);
            const map = mapByGroup.get(groupId);
            if (!map) continue;

            const precision = precisionFor(map.allTags);
            const wholePercent = computePercent(marks, max);
            const studentScores = scoresByStudentGroup.get(key);
            const date = row.date || new Date();
            const title = quizTitle(row);

            for (const tag of map.unitTags) {
                const standardId = toId(tag.standard);

                let earned = marks;
                let possible = max;
                let percent = wholePercent;
                let tagPrecision = precision === 'whole_assessment' ? 'whole_assessment' : 'standard_section';

                if (precision === 'standard_section' && map.allTags.length > 1) {
                    const points = studentScores ? studentScores.get(standardId) : null;
                    const maxPoints = toNumber(tag.maxPoints);
                    // Never fabricate per-standard points that were not entered.
                    if (points === null || points === undefined || maxPoints === null || maxPoints <= 0) continue;
                    earned = points;
                    possible = maxPoints;
                    percent = computePercent(points, maxPoints);
                }

                if (percent === null) continue;

                rows.push(createEvidenceRow({
                    studentId: toId(row.student),
                    standardId,
                    sourceType: 'gradebook_assessment',
                    sourceId: groupId,
                    sourceTitle: title,
                    date,
                    earned,
                    possible,
                    percent,
                    scale4: null,
                    precision: tagPrecision,
                    role: null,
                    category: row.category,
                    gradeType: row.gradeType,
                    scoredPoints: 1
                }));

                usedGroups.add(groupId);
            }
        }

        const sources = [...usedGroups].map((groupId) => {
            const sample = [...latestRow.values()]
                .find(({ row }) => toId(row.assessmentGroupId) === groupId);
            return {
                sourceType: 'gradebook_assessment',
                sourceId: groupId,
                title: quizTitle(sample?.row),
                workType: sample?.row?.category || sample?.row?.gradeType || '',
                date: groupDate.has(groupId) ? new Date(groupDate.get(groupId)) : null
            };
        });

        return { rows, sources };
    };

    return { collect };
};

export const gradebookEvidenceSource = createGradebookEvidenceSource();

export default gradebookEvidenceSource;
