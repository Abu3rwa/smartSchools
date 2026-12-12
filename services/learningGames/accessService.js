import School from '../../models/School.js';
import { resolveSchoolFeatureContext } from '../../middleware/featureGate.js';

export const GAME_ACCESS_MODES = ['all', 'selected'];

export function normalizeGameAccess(raw) {
    const value = raw && typeof raw === 'object' ? raw : {};
    const mode = GAME_ACCESS_MODES.includes(value.mode) ? value.mode : 'all';
    const slugs = Array.isArray(value.slugs)
        ? value.slugs.map((slug) => String(slug || '').trim()).filter(Boolean)
        : [];
    return { mode, slugs: Array.from(new Set(slugs)) };
}

export async function getSchoolGameAccess(schoolId) {
    const [school, context] = await Promise.all([
        School.findById(schoolId)
            .select('name settings.features settings.learningGames')
            .lean(),
        resolveSchoolFeatureContext(schoolId)
    ]);
    if (!school) return null;
    return {
        schoolId: String(school._id),
        schoolName: school.name || '',
        enabled: context?.features?.interactiveGames === true,
        ...normalizeGameAccess(school.settings?.learningGames)
    };
}

export function schoolCanUseGame(access, game) {
    if (!access || access.enabled !== true) return false;
    if (!game || game.status !== 'published') return false;
    if (access.mode === 'selected') return access.slugs.includes(game.slug);
    return true;
}

export function gameVisibleToGrade(game, grade) {
    if (!Number.isFinite(grade)) return true;
    return Array.isArray(game.grades) && game.grades.includes(grade);
}
