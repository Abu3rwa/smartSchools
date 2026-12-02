import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess, findUnit } from './unitLookup.js';
import CurriculumMap from '../../models/CurriculumMap.js';

const toId = (value) => (value ? String(value) : '');

/**
 * Records which unit the teacher is teaching now. The key must exist in the
 * current map; setting it never touches the map's version or its content.
 */
export const createCurrentUnitService = ({
    models = { CurriculumMap },
    assertAccess = assertClassSubjectStaffAccess,
    now = () => new Date()
} = {}) => {
    const setCurrentUnit = async ({ req, mapId, unitKey }) => {
        const map = await models.CurriculumMap.findOne({ _id: mapId, school: req.schoolId });
        assertCondition(map, 404, 'Curriculum map not found', { code: 'CURRICULUM_MAP_NOT_FOUND' });

        await assertAccess({
            req,
            classId: toId(map.classId),
            subjectId: toId(map.subject)
        });

        const unit = findUnit(map, unitKey);
        assertCondition(unit, 400, 'The unit is not in this map', { code: 'UNIT_NOT_FOUND' });

        map.currentUnitKey = String(unit.unitKey || unitKey);
        map.currentUnitSetAt = now();
        map.currentUnitSetBy = req.user?._id || null;
        await map.save();

        return {
            mapId: toId(map._id),
            unitKey: map.currentUnitKey,
            setAt: map.currentUnitSetAt,
            setBy: toId(map.currentUnitSetBy)
        };
    };

    return { setCurrentUnit };
};

export const currentUnitService = createCurrentUnitService();

export default currentUnitService;
