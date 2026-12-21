import api from '../config/api';

const practiceService = {
    // Student: Get my assigned standards
    getMyAssignments: async () => {
        const response = await api.get('/practice/my-assignments');
        return response.data;
    },

    // Student: Generate a practice question
    generateQuestion: async (data) => {
        const response = await api.post('/practice/generate', data);
        return response.data;
    },

    // Student: Submit an answer
    submitAnswer: async (data) => {
        const response = await api.post('/practice/submit', data);
        return response.data;
    },

    // Student/Parent: Get a single released assessment result
    getAssessmentResult: async (assignmentId, params = {}) => {
        const response = await api.get(`/practice/assessment/${assignmentId}/my-results`, { params });
        return response.data;
    },

    // Teacher/Admin: Release submitted assessment results to students and record
    // the released scores in the gradebook.
    releaseAssessmentResults: async (assignmentId) => {
        const response = await api.post(`/practice/assessment/${assignmentId}/release`);
        return response.data;
    },

    getInAppQuizReviews: async (assignmentId) => {
        const response = await api.get(`/practice/assessment/${assignmentId}/rubric-reviews`);
        return response.data;
    },

    gradeInAppQuizReview: async (assignmentId, studentId, options = {}) => {
        const response = await api.post(`/practice/assessment/${assignmentId}/rubric-grade`, {
            studentId,
            ...(options.regrade ? { regrade: true } : {})
        });
        return response.data;
    },

    gradeAllInAppQuizReviews: async (assignmentId) => {
        const response = await api.post(`/practice/assessment/${assignmentId}/rubric-grade-all`);
        return response.data;
    },

    approveInAppQuizReview: async (assignmentId, payload) => {
        const response = await api.post(`/practice/assessment/${assignmentId}/rubric-approve`, payload);
        return response.data;
    },

    approveSuggestedInAppQuizReviews: async (assignmentId) => {
        const response = await api.post(`/practice/assessment/${assignmentId}/rubric-approve-suggested`);
        return response.data;
    },

    // Teacher/Admin: flip one objective answer right or wrong; totals recompute on the server.
    overrideAttemptGrading: async (attemptId, { isCorrect, reason = '' }) => {
        const response = await api.put(`/practice/attempts/${attemptId}/override`, { isCorrect, reason });
        return response.data;
    },

    // Student: Get practice history for a standard
    getPracticeHistory: async (standardId, params = {}) => {
        const response = await api.get(`/practice/history/${standardId}`, { params });
        return response.data;
    },

    // Teacher/Admin: Get student progress
    getStudentProgress: async (studentId) => {
        const response = await api.get(`/practice/student/${studentId}/progress`);
        return response.data;
    },

    // Teacher/Admin: Get assignment-level progress
    getAssignmentProgress: async (assignmentId) => {
        const response = await api.get(`/practice/assignment/${assignmentId}/progress`);
        return response.data;
    }
};

export default practiceService;
