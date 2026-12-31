import mongoose from 'mongoose';
import CharacterTheme from '../models/CharacterTheme.js';
import PlpCycle from '../models/PlpCycle.js';
import PlpMonthConfig from '../models/PlpMonthConfig.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';

// The PLP record a note or a goal belongs to: the round or month, its theme,
// and the student's record in it, made when there is none yet.

const ACTIVITY_TEMPLATES = {
    confidence: {
        emerging: [
            'Journal: write three things that make you unique.',
            'Pair-share: discuss a personal strength with a classmate.',
            'Create a personal crest with symbols representing your values.',
        ],
        developing: [
            'Lead a small group discussion on a topic of your choice.',
            'Present one idea to the class without notes.',
            'Interview a role model about their confidence journey.',
        ],
        strong: [
            'Mentor a classmate in an area where you excel.',
            'Design a short lesson on self-identity for younger students.',
            'Reflect in writing: how has your confidence shaped your decisions this month?',
        ],
    },
    hope: {
        emerging: [
            'Write about a challenge you overcame and what you learned.',
            'Identify one person in your community you can support.',
            'Track one positive thing per day for a week.',
        ],
        developing: [
            'Lead a class gratitude circle.',
            'Plan and carry out a small act of service.',
            'Read and discuss a story of someone who turned hardship into strength.',
        ],
        strong: [
            'Design a service project for your class or community.',
            'Write a letter of encouragement to a struggling peer.',
            'Facilitate a classroom discussion on resilience.',
        ],
    },
    wisdom: {
        emerging: [
            'Ask three "why" questions about a topic this week.',
            'Compare two different perspectives on a current event.',
            'Create a mind map connecting a new concept to something you already know.',
        ],
        developing: [
            'Debate a complex issue using evidence from multiple sources.',
            'Design a decision-making framework for a real dilemma.',
            'Lead a Socratic seminar with your peers.',
        ],
        strong: [
            'Mentor classmates in critical thinking strategies.',
            'Write a reflective essay on a moral decision you faced.',
            'Create and teach a lesson connecting knowledge to real-life application.',
        ],
    },
};

export const resolveLevel = (weightedScore) => {
    if (weightedScore >= 4) return 'strong';
    if (weightedScore >= 2.5) return 'developing';
    return 'emerging';
};

export const generateActivities = (theme, level) => {
    return (ACTIVITY_TEMPLATES[theme]?.[level] || []).slice(0, 3);
};

export const resolveCycleById = async ({ schoolId, academicYear, cycleId }) => {
    if (!cycleId || !mongoose.isValidObjectId(cycleId)) return null;
    return PlpCycle.findOne({
        _id: cycleId,
        school: schoolId,
        academicYear,
    }).select('_id title startDate endDate status spotlightTraits minEvidenceCount').lean();
};

export const resolveCycleForDate = async ({ schoolId, academicYear, date }) => {
    if (!academicYear || !(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    return PlpCycle.findOne({
        school: schoolId,
        academicYear,
        status: { $in: ['published', 'draft'] },
        startDate: { $lte: date },
        endDate: { $gte: date },
    }).select('_id title startDate endDate status spotlightTraits minEvidenceCount').sort({ status: 1, printOrder: 1, startDate: 1 }).lean();
};

export const resolveObservationRecordTheme = async (schoolId, academicYear, month, preferredTheme = '') => {
    const cleanedPreferredTheme = String(preferredTheme || '').trim().toLowerCase();
    if (cleanedPreferredTheme) {
        return cleanedPreferredTheme;
    }

    const config = await PlpMonthConfig.findOne({
        school: schoolId,
        academicYear,
        month,
    }).select('theme').lean();
    if (config?.theme) return String(config.theme).trim().toLowerCase();

    const activeTheme = await CharacterTheme.findOne({
        school: schoolId,
        academicYear,
        active: true,
    }).sort({ displayOrder: 1 }).select('code').lean();
    if (activeTheme?.code) return String(activeTheme.code).trim().toLowerCase();

    return 'confidence';
};

export const findOrCreateObservationRecord = async ({
    user,
    studentId,
    classId,
    academicYear,
    cycleId = null,
    month,
    theme,
}) => {
    let record = cycleId ? await PlpStudentRecord.findOne({
        school: user.school,
        academicYear,
        cycle: cycleId,
        class: classId,
        student: studentId,
        teacher: user._id,
    }) : null;

    if (!record) {
        record = cycleId ? await PlpStudentRecord.findOne({
            school: user.school,
            academicYear,
            cycle: cycleId,
            class: classId,
            student: studentId,
        }).sort({ createdAt: -1 }) : null;
    }

    if (!record) {
        record = await PlpStudentRecord.findOne({
        school: user.school,
        academicYear,
        month,
        class: classId,
        student: studentId,
        teacher: user._id,
    });
    }

    if (!record) {
        record = await PlpStudentRecord.findOne({
            school: user.school,
            academicYear,
            month,
            class: classId,
            student: studentId,
        }).sort({ createdAt: -1 });
    }

    if (record) return record;

    const weightedScore = 0;
    return PlpStudentRecord.create({
        school: user.school,
        academicYear,
        cycle: cycleId,
        month,
        theme,
        teacher: user._id,
        class: classId,
        student: studentId,
        scores: {
            coreTrait: 0,
            secondaryTrait1: 0,
            secondaryTrait2: 0,
            secondaryTrait3: 0,
        },
        weightedScore,
        level: resolveLevel(weightedScore),
        recommendedActivities: generateActivities(theme, 'emerging'),
    });
};
