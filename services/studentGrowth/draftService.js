import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import Student from '../../models/Student.js';
import plpAiService from '../plpAiService.js';
import { matchStudentsInText, rosterNames } from '../plpObservationCaptureService.js';
import { growthError, requireClass } from './scopeService.js';

const KIND_BY_TYPE = { positive_example: 'positive', observation: 'observation', reflection: 'reflection', incident: 'problem' };

/**
 * Reads a draft before it is saved: the spelling, the students it names and a
 * suggested kind and trait. Nothing is stored; the teacher decides.
 */
export const readDraft = async ({ req, classId, text, ai = plpAiService }) => {
    const { scope, classroom } = await requireClass(req, classId);
    if (!scope.canWritePlp) throw growthError(403, 'You can read notes here, but not write them.', 'READ_ONLY');
    const [students, traits] = await Promise.all([
        Student.find({ school: req.schoolId, currentClass: classroom.id, status: 'active' })
            .select('_id firstName lastName studentId').sort({ firstName: 1, lastName: 1 }).lean(),
        PlpTraitConfig.find({ school: req.schoolId, isActive: true })
            .select('_id name code description month themeCode displayOrder').sort({ displayOrder: 1, name: 1 }).lean()
    ]);
    const found = matchStudentsInText(text, students);
    // One named student is "the student" to the model. Several stay anonymous,
    // so a shared note is never given to the wrong child.
    const read = await ai.classifyObservation(text, traits, {
        academicYear: scope.academicYear, capturedAt: new Date().toISOString()
    }, {
        name: found.matches.length === 1 ? found.matches[0].name : 'the student',
        roster: rosterNames(students)
    });
    return {
        // The model shortens a long note, so only a short one is replaced.
        text: text.length > 600 ? text : String(read.structuredNote || text),
        kind: KIND_BY_TYPE[read.evidenceType] || null,
        traitId: read.traitId ? String(read.traitId) : null,
        confidence: read.confidence ?? null,
        reason: String(read.rationale || '').slice(0, 500),
        studentIds: found.matches.map((row) => String(row.studentId)),
        sameName: found.ambiguous.map((row) => ({ name: row.matchedText, studentIds: row.candidateIds.map(String) }))
    };
};
