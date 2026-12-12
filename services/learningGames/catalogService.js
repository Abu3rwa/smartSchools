import School from '../../models/School.js';
import Student from '../../models/Student.js';
import Class from '../../models/Class.js';
import Subscription from '../../models/Subscription.js';
import LearningGame from '../../models/LearningGame.js';
import LearningGameVersion from '../../models/LearningGameVersion.js';
import { invalidateSchoolFeatureContext, resolveSchoolFeatureContext } from '../../middleware/featureGate.js';
import { validateGameHtml } from './htmlValidator.js';
import {
    getSchoolGameAccess,
    normalizeGameAccess,
    schoolCanUseGame,
    gameVisibleToGrade
} from './accessService.js';

const CATALOG_FIELDS = 'slug title summary subject grades minutes render renderFallback languages standards status currentVersion thumbnail createdAt updatedAt';

const publicGame = (game) => ({
    slug: game.slug,
    title: game.title,
    summary: game.summary,
    subject: game.subject,
    grades: game.grades,
    minutes: game.minutes,
    render: game.render,
    renderFallback: game.renderFallback,
    languages: game.languages,
    standards: game.standards,
    status: game.status,
    currentVersion: game.currentVersion,
    thumbnail: game.thumbnail
});

export async function listAdminCatalog() {
    const games = await LearningGame.find()
        .setOptions({ skipTenantFilter: true })
        .select(CATALOG_FIELDS)
        .sort({ updatedAt: -1 })
        .lean();
    if (games.length === 0) return [];
    const versions = await LearningGameVersion.find({ game: { $in: games.map((game) => game._id) } })
        .setOptions({ skipTenantFilter: true })
        .select('game version sizeBytes validation.passed createdAt')
        .sort({ createdAt: -1 })
        .lean();
    const byGame = new Map();
    versions.forEach((version) => {
        const key = String(version.game);
        if (!byGame.has(key)) byGame.set(key, []);
        byGame.get(key).push({
            version: version.version,
            sizeBytes: version.sizeBytes,
            passed: version.validation?.passed === true,
            createdAt: version.createdAt
        });
    });
    return games.map((game) => ({
        ...publicGame(game),
        id: String(game._id),
        versions: byGame.get(String(game._id)) || []
    }));
}

export async function getAdminGameFile(slug, version) {
    const game = await LearningGame.findOne({ slug })
        .setOptions({ skipTenantFilter: true })
        .lean();
    if (!game) return null;
    const versionNumber = String(version || game.currentVersion || '');
    if (!versionNumber) return null;
    const doc = await LearningGameVersion.findOne({ game: game._id, version: versionNumber })
        .setOptions({ skipTenantFilter: true })
        .select('+html')
        .lean();
    if (!doc) return null;
    return {
        slug: game.slug,
        title: game.title,
        summary: game.summary,
        version: doc.version,
        html: doc.html
    };
}

export async function uploadGameHtml({ html, uploadedBy }) {
    const initial = validateGameHtml({ html });
    if (!initial.manifest) {
        return { passed: false, errors: initial.errors, warnings: initial.warnings, game: null, version: null };
    }

    const slug = initial.manifest.slug;
    const existingGame = await LearningGame.findOne({ slug })
        .setOptions({ skipTenantFilter: true })
        .lean();
    const existingVersions = existingGame
        ? await LearningGameVersion.find({ game: existingGame._id })
            .setOptions({ skipTenantFilter: true })
            .select('version')
            .lean()
        : [];
    const report = validateGameHtml({
        html,
        expectedSlug: existingGame ? slug : '',
        existingVersions: existingVersions.map((item) => item.version)
    });
    if (!report.passed) {
        return { ...report, game: null, version: null };
    }

    const manifest = report.manifest;
    const game = await LearningGame.findOneAndUpdate(
        { slug },
        {
            $set: {
                title: manifest.title,
                summary: manifest.summary,
                subject: manifest.subject,
                grades: manifest.grades,
                minutes: manifest.minutes,
                render: manifest.render,
                renderFallback: manifest.renderFallback || manifest.fallback || '',
                languages: manifest.languages,
                standards: manifest.standards || []
            },
            $setOnInsert: {
                slug,
                status: 'draft',
                currentVersion: '',
                createdBy: uploadedBy || null
            }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true, skipTenantFilter: true }
    );

    await LearningGameVersion.create({
        game: game._id,
        version: manifest.version,
        sha256: report.sha256,
        sizeBytes: report.sizeBytes,
        manifest,
        validation: {
            passed: true,
            errors: [],
            warnings: report.warnings
        },
        html,
        uploadedBy: uploadedBy || null
    });

    return {
        passed: true,
        errors: [],
        warnings: report.warnings,
        manifest,
        game: publicGame(game),
        version: manifest.version
    };
}

export async function updateGameCatalog(slug, patch = {}) {
    const game = await LearningGame.findOne({ slug }).setOptions({ skipTenantFilter: true });
    if (!game) return null;
    if (patch.status !== undefined) {
        if (!['draft', 'published', 'retired'].includes(patch.status)) {
            throw Object.assign(new Error('Status must be draft, published or retired.'), { statusCode: 400 });
        }
        game.status = patch.status;
    }
    if (patch.currentVersion !== undefined) {
        const version = await LearningGameVersion.findOne({ game: game._id, version: String(patch.currentVersion) })
            .setOptions({ skipTenantFilter: true })
            .select('version')
            .lean();
        if (!version) {
            throw Object.assign(new Error(`Version ${patch.currentVersion} does not exist for this game.`), { statusCode: 400 });
        }
        game.currentVersion = version.version;
    }
    if (game.status === 'published' && !game.currentVersion) {
        throw Object.assign(new Error('Choose a current version before publishing.'), { statusCode: 400 });
    }
    await game.save();
    return publicGame(game);
}

export async function listSchoolsForGames() {
    const schools = await School.find()
        .setOptions({ skipTenantFilter: true })
        .select('name settings.features settings.learningGames')
        .sort({ name: 1 })
        .lean();
    return Promise.all(schools.map(async (school) => {
        const context = await resolveSchoolFeatureContext(school._id);
        return {
            id: String(school._id),
            name: school.name || '',
            enabled: context?.features?.interactiveGames === true,
            ...normalizeGameAccess(school.settings?.learningGames)
        };
    }));
}

export async function setSchoolGameAccess(schoolId, body = {}) {
    const school = await School.findById(schoolId).setOptions({ skipTenantFilter: true }).select('name').lean();
    if (!school) {
        throw Object.assign(new Error('School not found.'), { statusCode: 404 });
    }
    const enabled = body.enabled === true;
    const access = normalizeGameAccess(body);
    if (enabled && access.mode === 'selected' && access.slugs.length === 0) {
        throw Object.assign(new Error('Choose at least one game, or switch the school to all games.'), { statusCode: 400 });
    }
    if (enabled && access.mode === 'selected') {
        const published = await LearningGame.find({ slug: { $in: access.slugs }, status: 'published' })
            .setOptions({ skipTenantFilter: true })
            .select('slug')
            .lean();
        const publishedSlugs = new Set(published.map((game) => game.slug));
        const unknown = access.slugs.filter((slug) => !publishedSlugs.has(slug));
        if (unknown.length > 0) {
            throw Object.assign(new Error(`These games are not published: ${unknown.join(', ')}.`), { statusCode: 400 });
        }
    }
    await School.updateOne(
        { _id: schoolId },
        {
            $set: {
                'settings.features.interactiveGames': enabled,
                'settings.learningGames.mode': access.mode,
                'settings.learningGames.slugs': access.slugs
            }
        },
        { skipTenantFilter: true }
    );
    // Subscription features win over school settings when both exist, so the
    // same switch has to be written there or the toggle would look ignored.
    await Subscription.updateOne(
        { school: schoolId },
        { $set: { 'features.interactiveGames': enabled } },
        { skipTenantFilter: true }
    );
    invalidateSchoolFeatureContext(schoolId);
    return { id: String(school._id), name: school.name || '', enabled, ...access };
}

export async function studentGradeForUser(schoolId, userId) {
    const student = await Student.findOne({ user: userId, school: schoolId })
        .select('currentClass')
        .lean();
    if (!student?.currentClass) return null;
    const klass = await Class.findById(student.currentClass).select('grade').lean();
    return Number.isFinite(klass?.grade) ? klass.grade : null;
}

export async function listSchoolGames({ schoolId, userId, role }) {
    const access = await getSchoolGameAccess(schoolId);
    if (!access || !access.enabled) {
        return { games: [], access: access || null };
    }
    const query = { status: 'published' };
    if (access.mode === 'selected') query.slug = { $in: access.slugs };
    const games = await LearningGame.find(query)
        .setOptions({ skipTenantFilter: true })
        .select(CATALOG_FIELDS)
        .sort({ subject: 1, 'title.en': 1 })
        .lean();
    const grade = role === 'student' ? await studentGradeForUser(schoolId, userId) : null;
    return {
        games: games
            .filter((game) => gameVisibleToGrade(game, grade))
            .map((game) => ({ ...publicGame(game), id: String(game._id) })),
        access
    };
}

export async function getSchoolGameFile({ schoolId, slug }) {
    const access = await getSchoolGameAccess(schoolId);
    const game = await LearningGame.findOne({ slug })
        .setOptions({ skipTenantFilter: true })
        .lean();
    if (!game || !schoolCanUseGame(access, game)) {
        return null;
    }
    const doc = await LearningGameVersion.findOne({ game: game._id, version: game.currentVersion })
        .setOptions({ skipTenantFilter: true })
        .select('+html')
        .lean();
    if (!doc) return null;
    return {
        slug: game.slug,
        title: game.title,
        summary: game.summary,
        version: doc.version,
        html: doc.html
    };
}

export async function findPlayableGame({ schoolId, slug }) {
    const access = await getSchoolGameAccess(schoolId);
    const game = await LearningGame.findOne({ slug })
        .setOptions({ skipTenantFilter: true })
        .lean();
    if (!game || !schoolCanUseGame(access, game)) return null;
    return game;
}
