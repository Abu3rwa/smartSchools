import { assertCondition } from '../curriculum/curriculumErrors.js';
import { reteachCycleService } from './reteachCycleService.js';
import { supportPackService } from './supportPackService.js';
import { loadTeachingStatus } from './unitResultsService.js';

const toId = (value) => (value ? String(value) : '');

/**
 * One-tap respond (teaching status, new scoring only). One tap on a standard's
 * Not yet group starts the support round for those students and drafts its
 * practice and re-check. The drafted questions wait on the round for the
 * teacher to review; students see nothing until the teacher sends them. The
 * support live lesson is built by the teacher in the lesson builder, where the
 * cost is shown before anything is generated.
 */
export const createSupportRoundService = ({
    cycles = reteachCycleService,
    packs = supportPackService,
    teachingStatusLoader = loadTeachingStatus
} = {}) => {
    const assertNewScoring = async ({ req, classId, subjectId }) => {
        let settings = null;
        try {
            settings = await teachingStatusLoader({ schoolId: req.schoolId, classId, subjectId });
        } catch {
            settings = null;
        }
        assertCondition(settings?.useNewScoring === true, 409, 'Turn on the new scoring to use one-tap support', {
            code: 'TEACHING_STATUS_OFF'
        });
    };

    const respond = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        studentIds,
        note,
        followUpDate,
        practiceCount,
        recheckCount,
        sessionType
    }) => {
        await assertNewScoring({ req, classId, subjectId });
        const cycle = await cycles.createCycle({
            req,
            classId,
            subjectId,
            academicYear,
            unitKey,
            standardId,
            note,
            followUpDate,
            studentIds,
            requireSupport: true
        });

        // The round stands even if drafting fails; the teacher can draft again
        // from the card.
        let draft = null;
        let draftError = null;
        try {
            draft = await packs.draftPack({
                req,
                id: cycle.id,
                body: { practiceCount, recheckCount, sessionType, questionSource: 'draft_rest' }
            });
        } catch (error) {
            draftError = {
                code: error?.code || 'SUPPORT_DRAFT_FAILED',
                message: error?.message || 'The support draft could not be made'
            };
        }

        return {
            cycle: { ...cycle, hasDraft: Boolean(draft) },
            draft,
            draftError
        };
    };

    const roundScope = async ({ req, id }) => {
        const cycle = await cycles.findCycle({ req, id });
        await assertNewScoring({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    const draft = async ({ req, id, body = {} }) => {
        await roundScope({ req, id });
        return packs.draftPack({ req, id, body });
    };

    const addStudents = async ({ req, id, studentIds }) => {
        await roundScope({ req, id });
        return cycles.addStudents({ req, id, studentIds });
    };

    return { respond, draft, addStudents };
};

export const supportRoundService = createSupportRoundService();

export default supportRoundService;
