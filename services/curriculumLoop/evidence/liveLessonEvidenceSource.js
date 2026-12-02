import { createEvidenceRow } from './evidenceRow.js';
import { liveLessonEvidenceMode } from './evidenceSettings.js';
import { liveAnswerCredit } from '../../liveSessionGradebookService.js';
import { getAcademicYearDateRange } from '../../../utils/academicYear.js';
import LiveSession from '../../../models/LiveSession.js';
import LiveResponse from '../../../models/LiveResponse.js';
import Student from '../../../models/Student.js';

const MODE_FULL = 'full';

const toId = (value) => (value ? String(value) : '');

const number = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const responseOption = (response) => {
    const value = String(response?.selectedOptionId || response?.text || '').trim();
    return value ? value.slice(0, 200) : null;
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
    models = { LiveSession, LiveResponse, Student },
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
            .select('_id startedAt endedAt lessonSnapshot')
            .lean();
        if (sessions.length === 0) return { rows: [], sources: [] };

        // Resolve each session's question slides to a unit standard by slide id.
        const standardBySlide = new Map();
        const sessionById = new Map();
        for (const session of sessions) {
            const sessionId = toId(session._id);
            sessionById.set(sessionId, session);
            const slides = Array.isArray(session.lessonSnapshot?.slides) ? session.lessonSnapshot.slides : [];
            for (const slide of slides) {
                const standardId = toId(slide?.question?.standardId);
                if (!standardIdSet.has(standardId)) continue;
                standardBySlide.set(`${sessionId}:${toId(slide._id)}`, standardId);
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
            bucket.questions.push({
                questionKey: toId(response.slideId),
                isCorrect: credit >= 1,
                chosenOption: responseOption(response)
            });
            bucket.earned += Math.min(1, Math.max(0, number(credit) ?? 0));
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
