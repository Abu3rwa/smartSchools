import test from 'node:test';
import assert from 'node:assert/strict';

import {
    FEATURES,
    FEATURE_KEYS,
    coerceFeatureFlags,
    getFeaturesForPlan,
    getRequiredPlanForFeature
} from '../constants/features.js';
import School from '../models/School.js';
import Subscription from '../models/Subscription.js';
import SubscriptionPlan from '../models/SubscriptionPlan.js';
import { invalidateSchoolFeatureContext, requireFeature } from '../middleware/featureGate.js';

const runGate = (middleware, req) => new Promise((resolve) => {
    const res = {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            resolve({ statusCode: this.statusCode, payload, error: null, passed: false });
            return this;
        }
    };
    middleware(req, res, (error) => {
        resolve({ statusCode: res.statusCode, payload: null, error: error || null, passed: !error });
    });
});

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
            setOptions: () => ({
                lean: async () => null
            })
        })
    });
};

const restoreFeatureSources = () => {
    School.findById = originalSchoolFindById;
    Subscription.findOne = originalSubscriptionFindOne;
    SubscriptionPlan.findOne = originalSubscriptionPlanFindOne;
};

test('curriculumLoop is an override-only feature', () => {
    assert.ok(FEATURES.curriculumLoop, 'curriculumLoop must exist in the feature catalog');
    assert.equal(FEATURES.curriculumLoop.label, 'Curriculum Assessment Loop');
    assert.deepEqual(FEATURES.curriculumLoop.plans, []);
    assert.ok(FEATURE_KEYS.includes('curriculumLoop'));
});

test('curriculumLoop is off for every plan and needs no plan upgrade', () => {
    assert.equal(getFeaturesForPlan('starter').curriculumLoop, false);
    assert.equal(getFeaturesForPlan('professional').curriculumLoop, false);
    assert.equal(getFeaturesForPlan('enterprise').curriculumLoop, false);
    assert.equal(getRequiredPlanForFeature('curriculumLoop'), null);
});

test('coerceFeatureFlags keeps an explicit curriculumLoop override', () => {
    assert.deepEqual(coerceFeatureFlags({ curriculumLoop: true }), { curriculumLoop: true });
    assert.deepEqual(coerceFeatureFlags({ curriculumLoop: false }), { curriculumLoop: false });
    assert.deepEqual(coerceFeatureFlags({ curriculumLoop: 'yes' }), {});
});

test('requireFeature denies curriculumLoop on a plan without Academic Intelligence', async () => {
    stubFeatureSources({ plan: 'starter', overrides: {} });
    invalidateSchoolFeatureContext('school-loop-default');

    try {
        const result = await runGate(requireFeature('curriculumLoop'), {
            schoolId: 'school-loop-default',
            user: { role: 'teacher' }
        });

        assert.equal(result.passed, false);
        assert.equal(result.statusCode, 403);
        assert.equal(result.payload.code, 'FEATURE_LOCKED');
    } finally {
        restoreFeatureSources();
    }
});

test('curriculumLoop follows academicIntelligence so all old AE schools switch together (Q6)', async () => {
    for (const plan of ['professional', 'enterprise']) {
        const schoolId = `school-loop-ai-${plan}`;
        stubFeatureSources({ plan, overrides: {} });
        invalidateSchoolFeatureContext(schoolId);

        try {
            const result = await runGate(requireFeature('curriculumLoop'), {
                schoolId,
                user: { role: 'teacher' }
            });

            assert.equal(result.passed, true, `${plan} schools with Academic Intelligence must get the loop`);
            assert.equal(result.error, null);
        } finally {
            restoreFeatureSources();
        }
    }
});

test('requireFeature allows curriculumLoop with a school override', async () => {
    stubFeatureSources({ plan: 'starter', overrides: { curriculumLoop: true } });
    invalidateSchoolFeatureContext('school-loop-override');

    try {
        const result = await runGate(requireFeature('curriculumLoop'), {
            schoolId: 'school-loop-override',
            user: { role: 'teacher' }
        });

        assert.equal(result.passed, true);
        assert.equal(result.error, null);
    } finally {
        restoreFeatureSources();
    }
});
