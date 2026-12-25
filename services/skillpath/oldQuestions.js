// Finds and removes the SkillPath questions made before every question had a
// standard. Student answers, points, badges and marks are never touched: each
// finished practice keeps its own copy of the questions it asked.
import GameAssignment from '../../models/GameAssignment.js';
import GameAttempt from '../../models/GameAttempt.js';
import GamePack from '../../models/GamePack.js';
import GameProfile from '../../models/GameProfile.js';
import GameRewardEvent from '../../models/GameRewardEvent.js';
import GameSession from '../../models/GameSession.js';
import School from '../../models/School.js';

const all = { skipTenantFilter: true };
const id = (value) => String(value || '');
// Questions from the new pages live in packs marked 'publish'.
const oldPacks = (schoolId) => ({ origin: { $ne: 'publish' }, ...(schoolId ? { school: schoolId } : {}) });

export const buildOldQuestionReport = async ({ schoolId = null } = {}) => {
    const packs = await GamePack.find(oldPacks(schoolId)).setOptions(all).select('school status items.externalId').lean();
    const openWork = await GameAssignment.find({ pack: { $in: packs.map((pack) => pack._id) }, status: 'open' }).setOptions(all).select('school pack').lean();
    const schools = await School.find({ _id: { $in: [...new Set(packs.map((pack) => id(pack.school)))] } }).select('name').lean();
    const nameBy = new Map(schools.map((school) => [id(school._id), school.name]));
    const rows = new Map();
    const rowFor = (school) => {
        if (!rows.has(id(school))) {
            rows.set(id(school), { schoolId: id(school), schoolName: nameBy.get(id(school)) || id(school), sets: 0, published: 0, questions: 0, openWork: 0 });
        }
        return rows.get(id(school));
    };
    packs.forEach((pack) => {
        const row = rowFor(pack.school);
        row.sets += 1;
        row.published += pack.status === 'published' ? 1 : 0;
        row.questions += (pack.items || []).length;
    });
    openWork.forEach((work) => { rowFor(work.school).openWork += 1; });
    return { packIds: packs.map((pack) => pack._id), openWorkIds: openWork.map((work) => work._id), rows: [...rows.values()] };
};

/** What must be the same before and after. */
export const countStudentHistory = async ({ schoolId = null } = {}) => {
    const scope = schoolId ? { school: schoolId } : {};
    const [answers, practices, points, profiles] = await Promise.all(
        [GameAttempt, GameSession, GameRewardEvent, GameProfile].map((model) => model.countDocuments(scope).setOptions(all))
    );
    return { answers, practices, points, profiles };
};

export const readBackup = async ({ packIds, openWorkIds }) => ({
    kind: 'skillpath-old-questions',
    savedAt: new Date(),
    packs: await GamePack.find({ _id: { $in: packIds } }).setOptions(all).lean(),
    openWork: openWorkIds
});

/** Removes only what the backup holds, and closes the work that asked it. */
export const removeOldQuestions = async (backup) => {
    const packIds = backup.packs.map((pack) => pack._id);
    const closed = await GameAssignment.updateMany(
        { _id: { $in: backup.openWork }, status: 'open' }, { $set: { status: 'closed' } }, all
    );
    const removed = await GamePack.deleteMany({ _id: { $in: packIds }, ...oldPacks() }, all);
    return { removed: removed.deletedCount, closed: closed.modifiedCount };
};

/** Puts back everything from a backup file. Sets that still exist are left alone. */
export const restoreOldQuestions = async (backup) => {
    let restored = 0;
    for (const pack of backup.packs) {
        if (await GamePack.findOne({ _id: pack._id }).setOptions(all).select('_id').lean()) continue;
        await GamePack.collection.insertOne(pack);
        restored += 1;
    }
    const reopened = await GameAssignment.updateMany({ _id: { $in: backup.openWork }, status: 'closed' }, { $set: { status: 'open' } }, all);
    return { restored, reopened: reopened.modifiedCount };
};
