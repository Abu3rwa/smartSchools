import express from 'express';
import { protect } from '../middleware/auth.js';
import { superAdminOnly } from '../middleware/tenantIsolation.js';
import {
    getCatalog,
    getGameSource,
    listSchoolAccess,
    updateCatalogEntry,
    updateSchoolAccess,
    uploadGame
} from '../controllers/learningGameAdminController.js';

const router = express.Router();

// Platform-level catalog: games belong to the platform, not one school.
router.use(protect);
router.use(superAdminOnly);

router.get('/', getCatalog);
router.post('/upload', uploadGame);
router.get('/schools', listSchoolAccess);
router.patch('/schools/:schoolId', updateSchoolAccess);
router.get('/:slug/source', getGameSource);
router.patch('/:slug', updateCatalogEntry);

export default router;
