import { asyncHandler } from '../middleware/errorHandler.js';
import {
    getSchoolAcademicExcellenceSettings,
    updateSchoolAcademicExcellenceSettings
} from '../services/academicExcellenceSettingsService.js';

/* ─── Settings (mounted on /schools/:schoolId/academic-excellence) ── */

/**
 * GET /schools/:schoolId/academic-excellence/settings
 */
export const getAcademicExcellenceSettings = asyncHandler(async (req, res) => {
    const settings = await getSchoolAcademicExcellenceSettings(req.schoolId);
    res.json({ success: true, data: settings });
});

/**
 * PATCH /schools/:schoolId/academic-excellence/settings
 */
export const updateAcademicExcellenceSettings = asyncHandler(async (req, res) => {
    const updated = await updateSchoolAcademicExcellenceSettings(req.schoolId, req.body, {
        updatedBy: req.user?._id || req.user?.id || null
    });
    res.json({ success: true, data: updated });
});
