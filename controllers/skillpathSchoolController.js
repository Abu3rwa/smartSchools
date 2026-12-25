import { schoolOverview, updateSchoolRules } from '../services/skillpath/schoolOverview.js';
import { answer } from './skillpathTeacherController.js';

export const getSchoolOverview = answer(async (req, res) => res.json({ success: true, data: await schoolOverview(req) }));
export const patchSchoolRules = answer(async (req, res) => res.json({ success: true, data: { rules: await updateSchoolRules(req, req.body || {}) } }));
