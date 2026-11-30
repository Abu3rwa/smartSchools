import { getUnitStandards } from '../unitLookup.js';
import { listClassStudents } from '../../classworkSelfCheckService.js';
import CurriculumUnitAssessment from '../../../models/CurriculumUnitAssessment.js';
import { resolveEvidencePurpose } from './evidenceRow.js';
import { standardsTestEvidenceSource } from './standardsTestEvidenceSource.js';
import { gradebookEvidenceSource } from './gradebookEvidenceSource.js';

const toId = (value) => (value ? String(value) : '');

const rowLinkKey = (row) => (row.sourceType === 'standards_test'
    ? `standard_assignment:${toId(row.sourceId)}`
    : `gradebook_assessment:${toId(row.sourceId)}`);

const sourceLinkKey = (source) => (source.sourceType === 'standards_test'
    ? `standard_assignment:${toId(source.sourceId)}`
    : `gradebook_assessment:${toId(source.sourceId)}`);

const toDate = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

export const createCollectUnitEvidence = ({
    testSource = standardsTestEvidenceSource,
    quizSource = gradebookEvidenceSource,
    loadRoster = listClassStudents,
    models = { CurriculumUnitAssessment }
} = {}) => {
    const collectUnitEvidence = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        unit
    }) => {
        const standards = getUnitStandards(unit);
        const standardIds = standards.map((standard) => toId(standard.id)).filter(Boolean);

        const roster = await loadRoster({ schoolId, classId });
        const students = roster.map((student) => ({
            id: toId(student._id),
            name: [student.firstName, student.lastName].filter(Boolean).join(' ').trim()
        }));
        const studentIds = students.map((student) => student.id).filter(Boolean);

        if (standardIds.length === 0 || studentIds.length === 0) {
            return { standards, students, rows: [], sources: [] };
        }

        const unitKey = String(unit?.unitKey || unit?.key || '');
        const scope = { schoolId, classId, subjectId, academicYear, standardIds, studentIds };

        const [testResult, quizResult, links] = await Promise.all([
            testSource.collect(scope),
            quizSource.collect(scope),
            models.CurriculumUnitAssessment.find({
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                unitKey
            })
                .select('role sourceType standardAssignment assessmentGroupId')
                .lean()
        ]);

        const roleByLinkKey = new Map();
        for (const link of links) {
            const sourceId = link.sourceType === 'standard_assignment'
                ? link.standardAssignment
                : link.assessmentGroupId;
            roleByLinkKey.set(`${toId(link.sourceType)}:${toId(sourceId)}`, link.role);
        }

        const rows = [...testResult.rows, ...quizResult.rows]
            .map((row) => {
                const role = roleByLinkKey.get(rowLinkKey(row)) || null;
                return {
                    ...row,
                    role,
                    purpose: resolveEvidencePurpose({ role, sourceType: row.sourceType })
                };
            })
            .sort((a, b) => b.date - a.date);

        const sourceByKey = new Map();
        for (const source of [...testResult.sources, ...quizResult.sources]) {
            const key = sourceLinkKey(source);
            if (sourceByKey.has(key)) continue;
            sourceByKey.set(key, {
                sourceType: source.sourceType,
                sourceId: toId(source.sourceId),
                title: String(source.title || ''),
                date: toDate(source.date),
                role: roleByLinkKey.get(key) || null,
                linked: roleByLinkKey.has(key)
            });
        }

        const sources = [...sourceByKey.values()]
            .sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));

        return { standards, students, rows, sources };
    };

    return { collectUnitEvidence };
};

export const { collectUnitEvidence } = createCollectUnitEvidence();

export default collectUnitEvidence;
