import logger from '../utils/logger.js';
import {
    getAdminGameFile,
    listAdminCatalog,
    listSchoolsForGames,
    setSchoolGameAccess,
    updateGameCatalog,
    uploadGameHtml
} from '../services/learningGames/catalogService.js';

const sendError = (res, error) => {
    const status = error.statusCode || 500;
    if (status >= 500) logger.error('[learning-games]', error);
    res.status(status).json({ success: false, message: error.message || 'Something went wrong.' });
};

export async function getCatalog(req, res) {
    try {
        const games = await listAdminCatalog();
        res.json({ success: true, games });
    } catch (error) {
        sendError(res, error);
    }
}

export async function getGameSource(req, res) {
    try {
        const file = await getAdminGameFile(req.params.slug, req.query.version);
        if (!file) return res.status(404).json({ success: false, message: 'Game file not found.' });
        res.json({ success: true, file });
    } catch (error) {
        sendError(res, error);
    }
}

export async function uploadGame(req, res) {
    try {
        const html = typeof req.body === 'string' ? req.body : '';
        if (!html.trim()) {
            return res.status(400).json({ success: false, message: 'Attach a game HTML file as text/html or text/plain.' });
        }
        const report = await uploadGameHtml({ html, uploadedBy: req.user?._id || null });
        if (!report.passed) {
            return res.status(422).json({
                success: false,
                message: 'The game file did not pass validation.',
                errors: report.errors,
                warnings: report.warnings
            });
        }
        res.status(201).json({
            success: true,
            message: `Version ${report.version} of ${report.manifest.title.en} was added as a draft.`,
            game: report.game,
            version: report.version,
            warnings: report.warnings
        });
    } catch (error) {
        sendError(res, error);
    }
}

export async function updateCatalogEntry(req, res) {
    try {
        const game = await updateGameCatalog(req.params.slug, {
            status: req.body?.status,
            currentVersion: req.body?.currentVersion
        });
        if (!game) return res.status(404).json({ success: false, message: 'Game not found.' });
        res.json({ success: true, game });
    } catch (error) {
        sendError(res, error);
    }
}

export async function listSchoolAccess(req, res) {
    try {
        const schools = await listSchoolsForGames();
        res.json({ success: true, schools });
    } catch (error) {
        sendError(res, error);
    }
}

export async function updateSchoolAccess(req, res) {
    try {
        const school = await setSchoolGameAccess(req.params.schoolId, req.body || {});
        res.json({ success: true, school });
    } catch (error) {
        sendError(res, error);
    }
}
