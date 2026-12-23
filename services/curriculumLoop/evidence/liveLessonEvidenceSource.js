import { createEvidenceRow } from './evidenceRow.js';
import { liveLessonEvidenceMode } from './evidenceSettings.js';
import { liveAnswerCredit } from '../../liveSessionGradebookService.js';
import { getAcademicYearDateRange } from '../../../utils/academicYear.js';
import { parseStandardCodesFromNotes } from '../../../utils/standardCodeNotes.js';
import { normalizeStandardCode } from '../csvImport/curriculumCsvStandardMatcher.js';
import LiveSession from '../../../models/LiveSession.js';
import LiveResponse from '../../../models/LiveResponse.js';
import Student from '../../../models/Student.js';
import Standard from '../../../models/Standard.js';

const MODE_FULL = 'full';

// Slides also hold pictures and pages of HTML, which no score needs.
const SESSION_FIELDS = 'startedAt endedAt lessonSnapshot.title lessonSnapshot.slides._id '
    + 'lessonSnapshot.slides.question lessonSnapshot.slides.speakerNotes';

const toId = (value) => (value ? String(value) : '');

const number = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const responseOption = (response) => {
    const value = String(response?.selectedOptionId || response?.text || '').trim();
    return value ? value.slice(0, 200) : null;
};

const optionText = (options, optionId) => {
    const id = String(optionId || '').trim();
    if (!id) return null;
    const match = (Array.isArray(options) ? options : [])
        .find((option) => String(option?.id || '').trim() === id);
    return match ? String(match.text || '').trim() || null : null;
};

const slideDetails = (question) => {
    const options = (Array.isArray(question?.options) ? question.options : [])
        .map((option) => ({
            label: String(option?.id || '').trim(),
            text: String(option?.text || '').trim()
        }))
        .filter((option) => option.label || option.text);
    const correctIds = Array.isArray(question?.correctOptionIds)
        ? question.correctOptionIds
        : (question?.correctOptionId ? [question.correctOptionId] : []);
    const correctAnswer = correctIds
        .map((id) => optionText(options, id))
        .filter(Boolean)
        .join(' | ');
    return {
        questionText: String(question?.prompt || '').trim(),
        questionType: String(question?.kind || '').trim(),
        options,
        blanks: (Array.isArray(question?.blanks) ? question.blanks : [])
            .map((blank) => String(blank?.id || '').trim())
            .filter(Boolean),
        correctAnswer
    };
};

const sessionDate = (session) => session?.endedAt || session?.startedAt || null;

/**
 * Live-lesson evidence (D2). One live session's questions carry an optional
 * `standardId` (C5). A submitted `LiveResponse` is keyed by the answering
 * **User**, so it is mapped back to the roster's `Student` through `Student.user`
 * and only responses whose slide is tagged with a unit standard become evidence.
 * The session's Q10 weight decides how it counts: `teaching_only` (default)
 * feeds the current teaching status but never the reported level; `full` counts
 * as summative; `off` collects nothing.
 */
export const createLiveLessonEvidenceSource = ({
    models = { LiveSession, LiveResponse, Student, Standard },
    creditOf = liveAnswerCredit
} = {}) => {
    const collect = async ({
        schoolId,
        classId,
        academicYear,
        standardIds = [],
        studentIds = [],
        evidence = null,
        academicYearDateRange = null
    }) => {
        const mode = liveLessonEvidenceMode(evidence);
        if (mode === 'off') return { rows: [], sources: [] };

        const standardIdSet = new Set(standardIds.map(toId).filter(Boolean));
        const studentIdSet = new Set(studentIds.map(toId).filter(Boolean));
        if (standardIdSet.size === 0 || studentIdSet.size === 0) {
            return { rows: [], sources: [] };
        }

        // A live answer is stored against the answering User; evidence rows use
        // the roster's Student id, so the two are bridged for this roster only.
        const roster = await models.Student.find({
            school: schoolId,
            _id: { $in: [...studentIdSet] }
        })
            .select('_id user')
            .lean();
        const studentByUser = new Map();
        for (const student of roster) {
            const userId = toId(student.user);
            if (userId) studentByUser.set(userId, toId(student._id));
        }
        if (studentByUser.size === 0) return { rows: [], sources: [] };

        const range = academicYearDateRange || getAcademicYearDateRange(academicYear);
        const sessionQuery = { school: schoolId, classId, status: 'ended' };
        if (range) sessionQuery.startedAt = { $gte: range.startDate, $lte: range.endDate };

        const sessions = await models.LiveSession.find(sessionQuery)
            .select(SESSION_FIELDS)
            .lean();
        if (sessions.length === 0) return { rows: [], sources: [] };

        // Resolve each session's question slides to a unit standard by slide id.
        // An explicit standardId wins; otherwise fall back to a "Standard: <code>"
        // line in the speaker notes, matched only against this unit's standards.
        const standardBySlide = new Map();
        const detailsBySlide = new Map();
        const sessionById = new Map();
        const noteCandidates = [];
        for (const session of sessions) {
            const sessionId = toId(session._id);
            sessionById.set(sessionId, session);
            const slides = Array.isArray(session.lessonSnapshot?.slides) ? session.lessonSnapshot.slides : [];
            let questionNumber = 0;
            for (const slide of slides) {
                if (!slide?.question) continue;
                questionNumber += 1;
                const key = `${sessionId}:${toId(slide._id)}`;
                detailsBySlide.set(key, { ...slideDetails(slide.question), questionNumber });
                const explicit = toId(slide?.question?.standardId);
                if (explicit && standardIdSet.has(explicit)) {
                    standardBySlide.set(key, explicit);
                    continue;
                }
                const [noteCode] = parseStandardCodesFromNotes(slide?.speakerNotes);
                if (noteCode) noteCandidates.push({ key, code: noteCode });
            }
        }

        if (noteCandidates.length > 0) {
            // Only codes belonging to this unit can match, so resolve within the
            // unit's own standards and skip any code that maps to more than one.
            const unitStandards = await models.Standard.find({
                _id: { $in: [...standardIdSet] },
                school: schoolId
            })
                .select('_id code')
                .lean();
            const codeToId = new Map();
            const ambiguousCodes = new Set();
            for (const standard of unitStandards) {
                const code = normalizeStandardCode(standard.code);
                if (!code) continue;
                if (codeToId.has(code)) {
                    ambiguousCodes.add(code);
                } else {
                    codeToId.set(code, toId(standard._id));
                }
            }
            for (const candidate of noteCandidates) {
                if (ambiguousCodes.has(candidate.code)) continue;
                const standardId = codeToId.get(candidate.code);
                if (standardId && standardIdSet.has(standardId)) {
                    standardBySlide.set(candidate.key, standardId);
                }
            }
        }
        if (standardBySlide.size === 0) return { rows: [], sources: [] };

        const userIds = [...studentByUser.keys()];
        const responses = await models.LiveResponse.find({
            school: schoolId,
            sessionId: { $in: [...sessionById.keys()] },
            studentId: { $in: userIds }
        })
            .select('sessionId studentId slideId selectedOptionId text isCorrect score grade submittedAt')
            .lean();

        const buckets = new Map();
        for (const response of responses) {
            const sessionId = toId(response.sessionId);
            const standardId = standardBySlide.get(`${sessionId}:${toId(response.slideId)}`);
            if (!standardId) continue;

            const studentId = studentByUser.get(toId(response.studentId));
            if (!studentId) continue;

            const credit = creditOf(response);
            if (credit === null) continue;

            const bucketKey = `${studentId}:${standardId}:${sessionId}`;
            if (!buckets.has(bucketKey)) {
                buckets.set(bucketKey, { studentId, standardId, sessionId, questions: [], earned: 0 });
            }
            const bucket = buckets.get(bucketKey);
            const slideId = toId(response.slideId);
            const details = detailsBySlide.get(`${sessionId}:${slideId}`) || {};
            const chosenLabel = optionText(details.options, response?.selectedOptionId);
            const creditValue = Math.min(1, Math.max(0, number(credit) ?? 0));
            bucket.questions.push({
                questionKey: slideId,
                isCorrect: credit >= 1,
                // Prefer the option's readable text; a raw option id is never
                // shown to the teacher.
                chosenOption: chosenLabel || responseOption(response),
                correctAnswer: details.correctAnswer || '',
                questionText: details.questionText,
                questionType: details.questionType,
                questionNumber: details.questionNumber,
                options: details.options,
                blanks: details.blanks,
                earned: creditValue,
                possible: 1
            });
            bucket.earned += creditValue;
        }

        const purpose = mode === MODE_FULL ? 'summative' : 'formative';
        const teachingOnly = mode !== MODE_FULL;

        const rows = [];
        const usedSessions = new Map();

        for (const bucket of buckets.values()) {
            const session = sessionById.get(bucket.sessionId);
            if (!session) continue;

            const date = sessionDate(session);
            if (!date) continue;

            const answered = bucket.questions.length;
            rows.push(createEvidenceRow({
                studentId: bucket.studentId,
                standardId: bucket.standardId,
                sourceType: 'live_lesson',
                sourceId: bucket.sessionId,
                sourceTitle: String(session.lessonSnapshot?.title || ''),
                date,
                earned: bucket.earned,
                possible: answered,
                precision: 'question',
                purpose,
                teachingOnly,
                scoredPoints: answered,
                questions: bucket.questions
            }));

            usedSessions.set(bucket.sessionId, session);
        }

        const sources = [...usedSessions.values()].map((session) => ({
            sourceType: 'live_lesson',
            sourceId: toId(session._id),
            title: String(session.lessonSnapshot?.title || ''),
            date: sessionDate(session)
        }));

        return { rows, sources };
    };

    return { collect };
};

export const liveLessonEvidenceSource = createLiveLessonEvidenceSource();

export default liveLessonEvidenceSource;
