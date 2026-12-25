import test from 'node:test';
import assert from 'node:assert/strict';

import curriculumLoopRouter, { curriculumLoopFeatureGate } from '../routes/curriculumLoopRoutes.js';
import curriculumMapRouter from '../routes/curriculumMapRoutes.js';
import School from '../models/School.js';
import Subscription from '../models/Subscription.js';
import SubscriptionPlan from '../models/SubscriptionPlan.js';
import { invalidateSchoolFeatureContext } from '../middleware/featureGate.js';

const originalSchoolFindById = School.findById;
const originalSubscriptionFindOne = Subscription.findOne;
const originalSubscriptionPlanFindOne = SubscriptionPlan.findOne;

const stubFeatureSources = ({ plan = 'starter', overrides = {} }) => {
    School.findById = () => ({
        select: () => ({
            lean: async () => ({ subscription: { plan }, settings: { features: overrides } })
        })
    });
    Subscription.findOne = () => ({ lean: async () => null });
    SubscriptionPlan.findOne = () => ({
        select: () => ({
            setOptions: () => ({ lean: async () => null })
        })
    });
};

const restoreFeatureSources = () => {
    School.findById = originalSchoolFindById;
    Subscription.findOne = originalSubscriptionFindOne;
    SubscriptionPlan.findOne = originalSubscriptionPlanFindOne;
};

const runGate = (middleware, req) => new Promise((resolve) => {
    const res = {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            resolve({ statusCode: this.statusCode, payload, passed: false });
            return this;
        }
    };
    middleware(req, res, (error) => {
        resolve({ statusCode: res.statusCode, payload: null, error: error || null, passed: !error });
    });
});

test('the curriculum-loop router is mounted behind the curriculumLoop feature gate', () => {
    assert.ok(curriculumLoopRouter.stack.length >= 4);
    const gateLayer = curriculumLoopRouter.stack.find((layer) => layer.handle === curriculumLoopFeatureGate);
    assert.ok(gateLayer, 'requireFeature("curriculumLoop") must be mounted on the router');
    assert.equal(typeof curriculumLoopRouter, 'function');
});

test('the mounted gate blocks requests while the feature is off', async () => {
    stubFeatureSources({ plan: 'starter', overrides: {} });
    invalidateSchoolFeatureContext('school-loop-route-off');

    try {
        const result = await runGate(curriculumLoopFeatureGate, {
            schoolId: 'school-loop-route-off',
            user: { role: 'teacher' }
        });
        assert.equal(result.passed, false);
        assert.equal(result.statusCode, 403);
    } finally {
        restoreFeatureSources();
    }
});

test('the mounted gate passes requests when the school enables the feature', async () => {
    stubFeatureSources({ plan: 'starter', overrides: { curriculumLoop: true } });
    invalidateSchoolFeatureContext('school-loop-route-on');

    try {
        const result = await runGate(curriculumLoopFeatureGate, {
            schoolId: 'school-loop-route-on',
            user: { role: 'teacher' }
        });
        assert.equal(result.passed, true);
    } finally {
        restoreFeatureSources();
    }
});

const findCsvRoute = (routePath) => curriculumMapRouter.stack.find(
    (layer) => layer.route?.path === routePath && layer.route.methods?.post
);

for (const routePath of ['/:mapId/import/csv/preview', '/:mapId/import/csv/apply']) {
    test(`the map CSV route ${routePath} runs the curriculumLoop feature gate`, async () => {
        const route = findCsvRoute(routePath);
        assert.ok(route, `route ${routePath} must be mounted on the curriculum map router`);
        assert.ok(route.route.stack.length >= 4, 'authorize + feature gate + validation + handler must be mounted');

        const gate = route.route.stack[1].handle;

        stubFeatureSources({ plan: 'starter', overrides: {} });
        invalidateSchoolFeatureContext('school-csv-route-off');
        try {
            const blocked = await runGate(gate, { schoolId: 'school-csv-route-off', user: { role: 'teacher' } });
            assert.equal(blocked.passed, false);
            assert.equal(blocked.statusCode, 403);
        } finally {
            restoreFeatureSources();
        }

        stubFeatureSources({ plan: 'starter', overrides: { curriculumLoop: true } });
        invalidateSchoolFeatureContext('school-csv-route-on');
        try {
            const allowed = await runGate(gate, { schoolId: 'school-csv-route-on', user: { role: 'teacher' } });
            assert.equal(allowed.passed, true);
        } finally {
            restoreFeatureSources();
        }
    });
}

test('the units endpoint is mounted behind the feature gate with query validation', () => {
    const route = curriculumLoopRouter.stack.find(
        (layer) => layer.route?.path === '/units' && layer.route.methods?.get
    );
    assert.ok(route, 'GET /units must be mounted on the loop router');
    assert.ok(route.route.stack.length >= 2, 'validation and handler must be mounted');
});

test('the admin summary route is staff-only and validated', async () => {
    const route = curriculumLoopRouter.stack.find(
        (layer) => layer.route?.path === '/admin-summary' && layer.route.methods?.get
    );
    assert.ok(route, 'GET /admin-summary must be mounted on the loop router');
    assert.ok(route.route.stack.length >= 3, 'authorize, validation and handler must be mounted');

    const authorizeLayer = route.route.stack[0].handle;

    const teacher = await runGate(authorizeLayer, { user: { role: 'teacher' } });
    assert.equal(teacher.passed, false);
    assert.equal(teacher.statusCode, 403);

    const principal = await runGate(authorizeLayer, { user: { role: 'department_principal' } });
    assert.equal(principal.passed, true);

    const admin = await runGate(authorizeLayer, { user: { role: 'admin' } });
    assert.equal(admin.passed, true);
});

for (const path of ['/teacher-summary', '/teacher-class-levels']) test(`the ${path} route is for teachers and validated`, async () => {
    const route = curriculumLoopRouter.stack.find(
        (layer) => layer.route?.path === path && layer.route.methods?.get
    );
    assert.ok(route, `GET ${path} must be mounted on the loop router`);
    assert.ok(route.route.stack.length >= 3, 'authorize, validation and handler must be mounted');

    const authorizeLayer = route.route.stack[0].handle;
    for (const role of ['student', 'parent']) {
        const refused = await runGate(authorizeLayer, { user: { role } });
        assert.equal(refused.statusCode, 403);
    }
    const teacher = await runGate(authorizeLayer, { user: { role: 'teacher' } });
    assert.equal(teacher.passed, true);
});

const unitRoutes = [
    ['GET', '/units/:unitKey/hub'],
    ['GET', '/units/:unitKey/results'],
    ['GET', '/workspace'],
    ['POST', '/units/:unitKey/assessments'],
    ['DELETE', '/units/:unitKey/assessments/:linkId'],
    ['POST', '/units/:unitKey/resources'],
    ['DELETE', '/units/:unitKey/resources/:resourceId'],
    ['GET', '/gradebook-assessments'],
    ['GET', '/gradebook-assessments/:assessmentGroupId/standards'],
    ['PUT', '/gradebook-assessments/:assessmentGroupId/standards'],
    ['GET', '/gradebook-assessments/:assessmentGroupId/scores'],
    ['PUT', '/gradebook-assessments/:assessmentGroupId/scores'],
    ['GET', '/form-assessments'],
    ['GET', '/form-assessments/:assignmentId/standards'],
    ['PUT', '/form-assessments/:assignmentId/standards'],
    ['POST', '/reteach-cycles'],
    ['GET', '/reteach-cycles'],
    ['GET', '/reteach-cycles/:id'],
    ['PATCH', '/reteach-cycles/:id'],
    ['POST', '/reteach-cycles/:id/student-messages'],
    ['GET', '/reteach-cycles/:id/support-pack'],
    ['POST', '/reteach-cycles/:id/support-pack'],
    ['GET', '/reteach-cycles/:id/support-prompt'],
    ['PUT', '/standards/:standardId/students/:studentId/level-override'],
    ['DELETE', '/standards/:standardId/students/:studentId/level-override'],
    ['PUT', '/maps/:mapId/current-unit'],
    ['POST', '/visits'],
    ['GET', '/narrative'],
    ['POST', '/narrative/polish'],
    ['POST', '/narrative/accept'],
    ['PUT', '/narrative/students/:studentId'],
    ['GET', '/narrative/students/:studentId/sheet']
];

for (const [method, routePath] of unitRoutes) {
    test(`${method} ${routePath} is mounted behind the feature gate`, () => {
        const route = curriculumLoopRouter.stack.find(
            (layer) => layer.route?.path === routePath && layer.route.methods?.[method.toLowerCase()]
        );
        assert.ok(route, `${method} ${routePath} must be mounted on the loop router`);
        assert.ok(route.route.stack.length >= 2, 'validation and handler must be mounted');
    });
}
