import Student from '../models/Student.js';
import SpellingRetestItem from '../models/SpellingRetestItem.js';
import SpellingSession from '../models/SpellingSession.js';
import SpellingPassage from '../models/SpellingPassage.js';
import SpellingIntegrityEvent from '../models/SpellingIntegrityEvent.js';
import SpellingWord from '../models/SpellingWord.js';

const notFound = (message) => Object.assign(new Error(message), { statusCode: 404 });

export async function resolveSpellingStudentId({ schoolId, requestedStudentId, user }) {
    if (user?.role !== 'student') return requestedStudentId || null;
    const student = await Student.findOne({ user: user._id, school: schoolId }).select('_id').lean();
    return student?._id || null;
}

export async function listSpellingSessions({
    schoolId,
    studentId,
    studentIds,
    limit = 50,
    viewerRole = 'student',
    activeOnly = false
}) {
    const query = activeOnly
        ? { school: schoolId, status: { $in: ['scheduled', 'in-progress'] } }
        : {
            school: schoolId,
            $or: [
                { status: 'scheduled' },
                { status: 'in-progress' },
                { 'attempts.0': { $exists: true } }
            ]
        };
    if (studentId) {
        query.student = studentId;
    } else if (Array.isArray(studentIds) && studentIds.length) {
        query.student = { $in: studentIds };
    }
    const maxLimit = Array.isArray(studentIds) && studentIds.length > 1 ? 500 : 100;
    const sessions = await SpellingSession.find(query)
        .sort({ startedAt: -1 })
        .limit(Math.min(Math.max(Number(limit) || 50, 1), maxLimit))
        .select(activeOnly
            ? 'student mode status assessmentType scheduledAt startedAt mistakeCount currentItem nextSequence curriculumGrade curriculumWeek'
            : 'student mode status assessmentType scheduledAt startedAt completedAt completionReason retestDeadline correctCount mistakeCount attempts currentItem nextSequence curriculumGrade curriculumWeek emailNotification passageEmailAudience emailStatus emailSentAt emailAttempts emailError retestEmailStatus')
        .lean();
    if (activeOnly) {
        sessions.sort((first, second) => {
            const firstPriority = first.status === 'in-progress' ? 0 : 1;
            const secondPriority = second.status === 'in-progress' ? 0 : 1;
            return firstPriority - secondPriority
                || new Date(second.startedAt).getTime() - new Date(first.startedAt).getTime();
        });
    }
    if (viewerRole !== 'student') {
        const activeSessions = sessions.filter((session) => session.status === 'in-progress');
        const wordIds = activeSessions.map((session) => session.currentItem?.wordId).filter(Boolean);
        const retestIds = activeSessions.map((session) => session.currentItem?.retestItemId).filter(Boolean);
        const [words, retests] = await Promise.all([
            wordIds.length ? SpellingWord.find({ _id: { $in: wordIds }, school: schoolId }).select('_id word grade week').lean() : [],
            retestIds.length ? SpellingRetestItem.find({ _id: { $in: retestIds }, school: schoolId }).select('_id wordSnapshot grade week').lean() : []
        ]);
        const wordById = new Map(words.map((word) => [String(word._id), word]));
        const retestById = new Map(retests.map((item) => [String(item._id), item]));
        for (const session of activeSessions) {
            const current = session.currentItem;
            const retest = current?.retestItemId ? retestById.get(String(current.retestItemId)) : null;
            const word = current?.wordId ? wordById.get(String(current.wordId)) : null;
            const currentItem = retest || word;
            session.currentWord = retest?.wordSnapshot || word?.word || null;
            session.currentWordGrade = currentItem?.grade || null;
            session.currentWordWeek = currentItem?.week || null;
            session.currentWordIsRetest = Boolean(retest);
        }
    }
    const passageQuery = SpellingPassage.find({
        school: schoolId,
        session: { $in: sessions.map((session) => session._id) },
        ...(viewerRole === 'student' ? { status: { $in: ['approved', 'sent'] } } : {})
    });
    const passages = await passageQuery
        .select(activeOnly
            ? '_id session status sentAt createdAt'
            : '_id session style missedWords content status generatedAt sentAt supersedes createdAt')
        .sort({ createdAt: 1 })
        .lean();
    const passagesBySession = new Map();
    passages.forEach((passage) => {
        const key = String(passage.session);
        const versions = passagesBySession.get(key) || [];
        versions.push(passage);
        passagesBySession.set(key, versions);
    });
    return sessions.map((session) => {
        const practicePassages = passagesBySession.get(String(session._id)) || [];
        return {
            ...session,
            practicePassage: practicePassages[practicePassages.length - 1] || null,
            practicePassages,
            hasSentPassage: practicePassages.some((passage) => passage.status === 'sent')
        };
    });
}

export async function getActiveSpellingSession({ schoolId, studentId }) {
    return SpellingSession.findOne({
        school: schoolId,
        student: studentId,
        status: 'in-progress'
    }).sort({ startedAt: -1 }).lean();
}

export async function getSpellingSession({ schoolId, sessionId, studentId }) {
    const query = { _id: sessionId, school: schoolId };
    if (studentId) query.student = studentId;
    const session = await SpellingSession.findOne(query).lean();
    if (!session) throw notFound('Spelling session not found');
    return session;
}

export async function listSpellingRetests({ schoolId, studentId, includeResolved = false, limit = 100 }) {
    const query = { school: schoolId, student: studentId };
    if (!includeResolved) query.status = 'pending';
    const items = await SpellingRetestItem.find(query)
        .sort({ status: 1, dueAt: 1, flaggedAt: 1 })
        .limit(Math.min(Math.max(Number(limit) || 100, 1), 200))
        .lean();
    return attachRetestMeanings({ schoolId, items });
}

// Students learn their retest words before the retest, so each item carries the
// word's meaning from the word list. The meaning is read only; a word with no
// definition (or one that was removed) simply has none.
async function attachRetestMeanings({ schoolId, items }) {
    const list = Array.isArray(items) ? items : [];
    const wordIds = [...new Set(list.map((item) => item?.sourceWord && String(item.sourceWord)).filter(Boolean))];
    if (wordIds.length === 0) return list;
    const words = await SpellingWord.find({ school: schoolId, _id: { $in: wordIds } })
        .select('_id definition')
        .lean();
    const meanings = new Map((words || []).map((word) => [String(word._id), String(word.definition || '').trim()]));
    return list.map((item) => {
        const definition = meanings.get(String(item.sourceWord)) || null;
        return definition ? { ...item, definition } : item;
    });
}

export async function recordSpellingIntegrityEvent({ schoolId, studentId, sessionId, eventId, sequence, occurredAt }) {
    const session = await SpellingSession.findOne({
        _id: sessionId,
        school: schoolId,
        student: studentId,
        status: 'in-progress'
    }).select('_id nextSequence').lean();
    if (!session) throw notFound('Active spelling session not found');
    if (sequence != null && sequence > session.nextSequence) {
        throw Object.assign(new Error('sequence is beyond the active spelling item'), { statusCode: 400 });
    }

    const existingEvent = await SpellingIntegrityEvent.findOne({ school: schoolId, session: sessionId, eventId }).lean();
    if (!existingEvent) {
        const count = await SpellingIntegrityEvent.countDocuments({ school: schoolId, session: sessionId });
        if (count >= 500) throw Object.assign(new Error('Spelling session visibility event limit reached'), { statusCode: 429 });
        try {
            await SpellingIntegrityEvent.create({
                school: schoolId,
                student: studentId,
                session: sessionId,
                eventId,
                eventType: 'page_hidden',
                sequence: sequence || null,
                occurredAt: occurredAt || null,
                receivedAt: new Date()
            });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }

    const count = await SpellingIntegrityEvent.countDocuments({ school: schoolId, session: sessionId });
    const event = await SpellingIntegrityEvent.findOne({ school: schoolId, session: sessionId, eventId }).lean();
    return { event, count };
}

export async function listSpellingIntegrityEvents({ schoolId, sessionId }) {
    const query = { school: schoolId, session: sessionId };
    const [count, events] = await Promise.all([
        SpellingIntegrityEvent.countDocuments(query),
        SpellingIntegrityEvent.find(query).sort({ receivedAt: -1 }).limit(100).lean()
    ]);
    return { count, events };
}
