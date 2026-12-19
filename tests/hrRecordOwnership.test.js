import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import StaffProfile from '../models/StaffProfile.js';
import ProfessionalDevelopment from '../models/ProfessionalDevelopment.js';
import { createPDRecord, updatePDRecord, updateContract } from '../controllers/hrController.js';
import Contract from '../models/Contract.js';

const id = () => new mongoose.Types.ObjectId();
const SCHOOL = id();
const OWN_PROFILE = id();
const COLLEAGUE_PROFILE = id();

const run = (handler, req) => new Promise((resolve) => {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; resolve(this); return this; }
    };
    handler(req, res, (err) => resolve({ ...res, error: err }));
});

const teacher = () => ({ _id: id(), role: 'teacher', roles: ['teacher'], school: SCHOOL });

const stubOwnProfile = (t) => {
    t.mock.method(StaffProfile, 'findOne', () => ({
        select() { return this; },
        lean: async () => ({ _id: OWN_PROFILE })
    }));
};

test('a teacher logging PD for a colleague logs it for themselves instead', async (t) => {
    stubOwnProfile(t);
    const create = t.mock.method(ProfessionalDevelopment, 'create', async (doc) => doc);

    await run(createPDRecord, {
        user: teacher(),
        body: { staffId: String(COLLEAGUE_PROFILE), title: 'Workshop', school: String(id()) }
    });

    const saved = create.mock.calls[0].arguments[0];
    assert.equal(String(saved.staff), String(OWN_PROFILE));
    assert.equal(String(saved.school), String(SCHOOL));
    assert.equal(saved.staffId, undefined);
});

test('a teacher can only update their own PD records, and cannot move them', async (t) => {
    stubOwnProfile(t);
    const update = t.mock.method(ProfessionalDevelopment, 'findOneAndUpdate', async () => null);

    await run(updatePDRecord, {
        user: teacher(),
        params: { id: String(id()) },
        body: { title: 'Edited', staff: String(COLLEAGUE_PROFILE), school: String(id()) }
    });

    const [filter, change] = update.mock.calls[0].arguments;
    assert.equal(String(filter.staff), String(OWN_PROFILE));
    assert.deepEqual(Object.keys(change.$set), ['title']);
});

test('an HR update never lets the body change the school or the staff member', async (t) => {
    const update = t.mock.method(Contract, 'findOneAndUpdate', () => ({ populate: async () => ({}) , then: (r) => r({}) }));

    await run(updateContract, {
        user: { _id: id(), role: 'admin', roles: ['admin'], school: SCHOOL },
        params: { id: String(id()) },
        body: { salary: 10, school: String(id()), staff: String(id()), $where: '1' }
    });

    const change = update.mock.calls[0].arguments[1];
    assert.deepEqual(Object.keys(change.$set), ['salary']);
});
