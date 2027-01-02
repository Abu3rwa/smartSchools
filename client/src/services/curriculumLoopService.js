import api from '../config/api';
import { printEndpoint } from '../utils/printDocument';
import { forgetRecentResults } from './recentCurriculumResults';

const toData = (response) => response?.data?.data ?? {};

// Results remembered before a change no longer hold after it.
const savesChange = (method) => async (...request) => {
    const response = await api[method](...request);
    forgetRecentResults();
    return response;
};
const write = {
    post: savesChange('post'),
    put: savesChange('put'),
    patch: savesChange('patch'),
    delete: savesChange('delete')
};

const scopeParams = ({ classId, subjectId, academicYear }) => {
    const params = { classId, subjectId };
    if (academicYear) params.academicYear = academicYear;
    return params;
};

export const curriculumLoopService = {
    async listUnits({ classId, subjectId, academicYear }) {
        const response = await api.get('/curriculum-loop/units', { params: scopeParams({ classId, subjectId, academicYear }) });
        return toData(response);
    },

    async getUnitHub({ classId, subjectId, academicYear, unitKey }) {
        const response = await api.get(`/curriculum-loop/units/${encodeURIComponent(unitKey)}/hub`, {
            params: scopeParams({ classId, subjectId, academicYear })
        });
        return toData(response);
    },

    async linkUnitAssessment({ classId, subjectId, academicYear, unitKey, payload }) {
        const response = await write.post(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/assessments`,
            payload,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async unlinkUnitAssessment({ unitKey, linkId }) {
        const response = await write.delete(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/assessments/${encodeURIComponent(linkId)}`
        );
        return toData(response);
    },

    async addUnitResource({ classId, subjectId, academicYear, unitKey, payload }) {
        const response = await write.post(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/resources`,
            payload,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async removeUnitResource({ unitKey, resourceId }) {
        const response = await write.delete(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/resources/${encodeURIComponent(resourceId)}`
        );
        return toData(response);
    },

    async listGradebookAssessments({ classId, subjectId, academicYear }) {
        const response = await api.get('/curriculum-loop/gradebook-assessments', {
            params: scopeParams({ classId, subjectId, academicYear })
        });
        return toData(response);
    },

    async listFormAssessments({ classId, subjectId, academicYear }) {
        const response = await api.get('/curriculum-loop/form-assessments', {
            params: scopeParams({ classId, subjectId, academicYear })
        });
        return toData(response);
    },

    async getFormQuestionTags({ classId, subjectId, academicYear, assignmentId }) {
        const response = await api.get(
            `/curriculum-loop/form-assessments/${encodeURIComponent(assignmentId)}/standards`,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async setFormQuestionTags({ classId, subjectId, academicYear, assignmentId, tags }) {
        const response = await write.put(
            `/curriculum-loop/form-assessments/${encodeURIComponent(assignmentId)}/standards`,
            { tags },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async listStandardTests({ classId, subjectId, academicYear, limit = 100 }) {
        const response = await api.get('/standard-assignments', {
            params: { ...scopeParams({ classId, subjectId, academicYear }), limit }
        });
        return toData(response);
    },

    async getAssessmentTags({ classId, subjectId, academicYear, assessmentGroupId }) {
        const response = await api.get(
            `/curriculum-loop/gradebook-assessments/${encodeURIComponent(assessmentGroupId)}/standards`,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async setAssessmentTags({ classId, subjectId, academicYear, assessmentGroupId, standards }) {
        const response = await write.put(
            `/curriculum-loop/gradebook-assessments/${encodeURIComponent(assessmentGroupId)}/standards`,
            { standards },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    /** The unit list and one unit's results together; `openResults` reads the answer. */
    async openWorkspace({ classId, subjectId, academicYear, unitKey = '', allStandards = false, sources = null, period = '' }) {
        const params = scopeParams({ classId, subjectId, academicYear });
        if (unitKey) params.unitKey = unitKey;
        if (allStandards) params.allStandards = true;
        if (sources) params.sources = sources;
        if (period) params.period = period;
        // Its caller tries again in two steps, which report their own errors.
        const response = await api.get('/curriculum-loop/workspace', { params, skipErrorToast: true });
        return toData(response);
    },

    /** The unit's results, with its support rounds as `cycles`. */
    async getUnitResults({ classId, subjectId, academicYear, unitKey, sources = null, period = '' }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), rounds: true };
        if (sources) params.sources = sources;
        if (period) params.period = period;
        const response = await api.get(`/curriculum-loop/units/${encodeURIComponent(unitKey)}/results`, {
            params
        });
        return toData(response);
    },

    async recordResponsesVisit({ classId, subjectId, academicYear, unitKey }) {
        const response = await api.post(
            '/curriculum-loop/visits',
            { unitKey: unitKey || '' },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    /** Results on all standards, with the support rounds of every unit as `cycles`. */
    async getClassResults({ classId, subjectId, academicYear, sources = null, period = '' }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), rounds: true };
        if (sources) params.sources = sources;
        if (period) params.period = period;
        const response = await api.get('/curriculum-loop/class-results', {
            params
        });
        return toData(response);
    },

    async getMisconceptionSummary({ classId, subjectId, academicYear, unitKey, standardId }) {
        const response = await api.get(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/standards/${encodeURIComponent(standardId)}/misconceptions`,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async getStandardHistory({ classId, subjectId, academicYear, studentId, standardId, unitKey, period = '' }) {
        const params = scopeParams({ classId, subjectId, academicYear });
        if (period) params.period = period;
        if (unitKey) params.unitKey = unitKey;
        const response = await api.get(
            `/curriculum-loop/students/${encodeURIComponent(studentId)}/standards/${encodeURIComponent(standardId)}/history`,
            { params }
        );
        return toData(response);
    },

    async getLiveGroupMembers({ classId, subjectId, academicYear, unitKey, standardId, studentIds }) {
        const response = await write.post(
            `/curriculum-loop/units/${encodeURIComponent(unitKey)}/standards/${encodeURIComponent(standardId)}/live-group-members`,
            { studentIds },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async getAdminSummary(academicYear, period = '') {
        const params = academicYear ? { academicYear } : {};
        if (period) params.period = period;
        const response = await api.get('/curriculum-loop/admin-summary', { params });
        return toData(response);
    },

    async setCurrentUnit({ mapId, unitKey }) {
        const response = await write.put(
            `/curriculum-loop/maps/${encodeURIComponent(mapId)}/current-unit`,
            { unitKey }
        );
        return toData(response);
    },

    async createReteachCycle({ classId, subjectId, academicYear, payload }) {
        const response = await write.post('/curriculum-loop/reteach-cycles', payload, {
            params: scopeParams({ classId, subjectId, academicYear })
        });
        return toData(response);
    },

    async getTeacherSummary({ academicYear, classId = '', refresh = false }) {
        const params = {};
        if (classId) params.classId = classId;
        if (academicYear) params.academicYear = academicYear;
        if (refresh) params.refresh = '1';
        const response = await api.get('/curriculum-loop/teacher-summary', { params, skipErrorToast: true });
        return toData(response);
    },

    /** Report levels on all standards of each class; no period means the school's default. */
    async getTeacherClassLevels({ academicYear, period = '', classId = '', refresh = false }) {
        const params = {};
        if (classId) params.classId = classId;
        if (academicYear) params.academicYear = academicYear;
        if (period) params.period = period;
        if (refresh) params.refresh = '1';
        const response = await api.get('/curriculum-loop/teacher-class-levels', { params, skipErrorToast: true });
        return toData(response);
    },

    async listSupportWork({ academicYear }) {
        const response = await api.get('/curriculum-loop/support-work', {
            params: academicYear ? { academicYear } : {},
            skipErrorToast: true
        });
        return toData(response);
    },

    async sendStudentMessages({ cycleId, kind, studentIds }) {
        const response = await write.post(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}/student-messages`,
            { kind, studentIds },
            { skipErrorToast: true }
        );
        return toData(response);
    },

    /** What the Give practice window shows before Send. */
    async getRespondPreview({ scope, studentIds, roundId = '', purpose = '' }) {
        const response = await api.get('/curriculum-loop/respond/preview', {
            params: { ...scope, studentIds: studentIds.join(','), ...(roundId ? { roundId } : {}), ...(purpose ? { purpose } : {}) },
            skipErrorToast: true
        });
        return toData(response);
    },

    async getMistakes({ scope, studentIds }) {
        const response = await api.get('/curriculum-loop/respond/mistakes', {
            params: { ...scope, studentIds: studentIds.join(',') },
            skipErrorToast: true
        });
        return toData(response);
    },

    async writeQuestions({ scope, studentIds, count, language, avoid }) {
        const response = await write.post(
            '/curriculum-loop/respond/questions',
            { studentIds, count, language, avoid },
            { params: scope, skipErrorToast: true, timeout: 120000 }
        );
        return toData(response);
    },

    async writeTeaching({ scope, studentIds, language }) {
        const response = await write.post(
            '/curriculum-loop/respond/teaching',
            { studentIds, language },
            { params: scope, skipErrorToast: true, timeout: 120000 }
        );
        return toData(response);
    },

    async sendPractice({ scope, payload }) {
        const response = await write.post('/curriculum-loop/respond', payload, {
            params: scope,
            skipErrorToast: true,
            timeout: 60000
        });
        return toData(response);
    },

    async assessStudents({ scope, payload }) {
        const response = await write.post('/curriculum-loop/respond/assess', payload, {
            params: scope,
            skipErrorToast: true,
            timeout: 60000
        });
        return toData(response);
    },

    async saveSupportLesson({ scope, payload }) {
        const response = await write.post('/curriculum-loop/respond/live-lesson', payload, {
            params: scope,
            skipErrorToast: true,
            timeout: 60000
        });
        return toData(response);
    },

    /** Help given in person: { sendKey, studentId, result, note, asked }. */
    async recordInPersonHelp({ scope, payload }) {
        const response = await write.post('/curriculum-loop/respond/in-person', payload, {
            params: scope,
            skipErrorToast: true
        });
        return toData(response);
    },

    async sendReportQuiz({ roundId, payload }) {
        const response = await write.post(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(roundId)}/report-quiz`,
            payload,
            { skipErrorToast: true, timeout: 60000 }
        );
        return toData(response);
    },

    async addQuickCheck({ roundId, questions, title }) {
        const response = await write.post(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(roundId)}/quick-check`,
            { questions, title },
            { skipErrorToast: true }
        );
        return toData(response);
    },

    async withdrawPractice({ roundId, closeForOthers = false }) {
        const response = await write.post(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(roundId)}/withdraw`,
            { closeForOthers },
            { skipErrorToast: true }
        );
        return toData(response);
    },

    async addRoundStudents({ roundId, studentIds }) {
        const response = await write.post(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(roundId)}/students`,
            { studentIds },
            { skipErrorToast: true }
        );
        return toData(response);
    },

    async listReteachCycles({ classId, subjectId, academicYear, unitKey, standardId }) {
        const params = scopeParams({ classId, subjectId, academicYear });
        if (unitKey) params.unitKey = unitKey;
        if (standardId) params.standardId = standardId;
        const response = await api.get('/curriculum-loop/reteach-cycles', { params });
        return toData(response);
    },

    async getReteachCycle({ id }) {
        const response = await api.get(`/curriculum-loop/reteach-cycles/${encodeURIComponent(id)}`);
        return toData(response);
    },

    async attachReteachAction({ cycleId, type, refId, refModel }) {
        const action = { type, refId };
        if (refModel) action.refModel = refModel;
        const response = await write.patch(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}`,
            { action }
        );
        return toData(response);
    },

    /**
     * Records a saved practice, re-check or lesson on its support round, and
     * opens the round first when the teacher started without one.
     */
    async recordRoundAction({ cycleId, plannedRound, type, refId, refModel }) {
        let id = cycleId;
        if (!id) {
            const { classId, subjectId, ...payload } = plannedRound;
            const round = await this.createReteachCycle({ classId, subjectId, payload });
            id = round.id;
        }
        return this.attachReteachAction({ cycleId: id, type, refId, refModel });
    },

    async closeReteachCycle({ cycleId }) {
        const response = await write.patch(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}`,
            { status: 'closed' }
        );
        return toData(response);
    },

    async updateReteachCycle({ cycleId, note, followUpDate }) {
        const payload = {};
        if (note !== undefined) payload.note = note;
        if (followUpDate !== undefined) payload.followUpDate = followUpDate;
        const response = await write.patch(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}`,
            payload
        );
        return toData(response);
    },

    async undoReteachCycle({ cycleId }) {
        const response = await write.patch(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}`,
            { status: 'undone' }
        );
        return toData(response);
    },

    async setAsideStandardEvidence({ classId, subjectId, academicYear, payload }) {
        const response = await write.post(
            '/curriculum-loop/set-asides',
            payload,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async restoreStandardEvidence({ id }) {
        const response = await write.delete(`/curriculum-loop/set-asides/${encodeURIComponent(id)}`);
        return toData(response);
    },

    async flagStandardQuestion({ classId, subjectId, academicYear, payload }) {
        const response = await write.post(
            '/curriculum-loop/question-flags',
            payload,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async unflagStandardQuestion({ id }) {
        const response = await write.delete(`/curriculum-loop/question-flags/${encodeURIComponent(id)}`);
        return toData(response);
    },

    async acceptStandardAnswer({ classId, subjectId, academicYear, standardId, questionKey, questionText, answer, reason }) {
        const response = await write.post(
            `/curriculum-loop/standards/${encodeURIComponent(standardId)}/accept-answer`,
            { questionKey, questionText, answer, ...(reason ? { reason } : {}) },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async saveTeacherCheck({ classId, subjectId, academicYear, payload }) {
        const response = await write.put(
            '/curriculum-loop/teacher-checks',
            payload,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async getUnitNarrative({ classId, subjectId, academicYear, unitKey, lang = 'en' }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), unitKey, lang };
        const response = await api.get('/curriculum-loop/narrative', { params });
        return toData(response);
    },

    async polishUnitNarrative({ classId, subjectId, academicYear, unitKey, lang = 'en' }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), unitKey, lang };
        const response = await write.post('/curriculum-loop/narrative/polish', {}, { params });
        return toData(response);
    },

    async acceptUnitNarrative({ classId, subjectId, academicYear, unitKey, lang = 'en', template }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), unitKey, lang };
        const response = await write.post('/curriculum-loop/narrative/accept', { template }, { params });
        return toData(response);
    },

    async saveStudentNarrative({ classId, subjectId, academicYear, unitKey, lang = 'en', studentId, nextStep, phraseKey }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), unitKey, lang };
        const response = await write.put(
            `/curriculum-loop/narrative/students/${encodeURIComponent(studentId)}`,
            { nextStep, phraseKey },
            { params }
        );
        return toData(response);
    },

    printStudentParentSheet({ classId, subjectId, academicYear, unitKey, lang = 'en', studentId }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), unitKey, lang };
        return printEndpoint(
            `/curriculum-loop/narrative/students/${encodeURIComponent(studentId)}/sheet`,
            { params }
        );
    },

    async getSupportPrompt({ cycleId, kind = 'questions', lang = 'en', count = 6 }) {
        const params = { kind, lang, count };
        const response = await api.get(
            `/curriculum-loop/reteach-cycles/${encodeURIComponent(cycleId)}/support-prompt`,
            { params }
        );
        return toData(response);
    },

    async getStandardPrompt({ classId, subjectId, academicYear, unitKey, standardId, group = 'not_yet', kind = 'full_pack', lang = 'en' }) {
        const params = { ...scopeParams({ classId, subjectId, academicYear }), group, kind, lang };
        if (unitKey) params.unitKey = unitKey;
        const response = await api.get(
            `/curriculum-loop/standards/${encodeURIComponent(standardId)}/support-prompt`,
            { params }
        );
        return toData(response);
    },

    async setLevelOverride({ classId, subjectId, academicYear, standardId, studentId, level, reason }) {
        const response = await write.put(
            `/curriculum-loop/standards/${encodeURIComponent(standardId)}/students/${encodeURIComponent(studentId)}/level-override`,
            { level, reason },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async clearLevelOverride({ classId, subjectId, academicYear, standardId, studentId }) {
        const response = await write.delete(
            `/curriculum-loop/standards/${encodeURIComponent(standardId)}/students/${encodeURIComponent(studentId)}/level-override`,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async getAssessmentScores({ classId, subjectId, academicYear, assessmentGroupId }) {
        const response = await api.get(
            `/curriculum-loop/gradebook-assessments/${encodeURIComponent(assessmentGroupId)}/scores`,
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async setAssessmentScores({ classId, subjectId, academicYear, assessmentGroupId, entries }) {
        const response = await write.put(
            `/curriculum-loop/gradebook-assessments/${encodeURIComponent(assessmentGroupId)}/scores`,
            { entries },
            { params: scopeParams({ classId, subjectId, academicYear }) }
        );
        return toData(response);
    },

    async previewMapCsvImport(mapId, payload) {
        const response = await write.post(`/curriculum-maps/${mapId}/import/csv/preview`, payload);
        return toData(response);
    },

    async applyMapCsvImport(mapId, payload) {
        const response = await write.post(`/curriculum-maps/${mapId}/import/csv/apply`, payload);
        return toData(response);
    }
};

export default curriculumLoopService;
