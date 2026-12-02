import express from 'express';
import { protect } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { academicExcellenceRetired } from '../middleware/academicExcellenceRetired.js';

// Retired in the standards decision-loop release. Every legacy endpoint answers
// 410 Gone for one release; the loop's settings live under /api/schools.
const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);
router.all('*', academicExcellenceRetired);

export default router;
