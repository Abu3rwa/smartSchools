import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api from '../../config/api';
import { resolvePracticeStatusAfterSubmit } from '../../utils/practiceFeedbackState';

// ─── Practice Core Thunks ───

// Student: Get my assignments
export const fetchMyAssignments = createAsyncThunk(
    'practice/fetchMyAssignments',
    async (params = {}, { rejectWithValue }) => {
        try {
            const response = await api.get('/practice/my-assignments', { params });
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to fetch assignments');
        }
    }
);

/** The error value when the teacher took the practice back; the page explains it. */
export const PRACTICE_WITHDRAWN = 'PRACTICE_WITHDRAWN';

/** The error value when a quick check waits for its practice; supportLock says which one. */
export const SUPPORT_RECHECK_LOCKED = 'SUPPORT_RECHECK_LOCKED';

// Student: Generate a question
export const generateQuestion = createAsyncThunk(
    'practice/generateQuestion',
    async (data, { rejectWithValue }) => {
        try {
            const response = await api.post('/practice/generate', data);
            return response.data.data;
        } catch (error) {
            if (error.response?.data?.code === PRACTICE_WITHDRAWN) return rejectWithValue(PRACTICE_WITHDRAWN);
            if (error.response?.data?.code === SUPPORT_RECHECK_LOCKED) {
                const supportLock = error.response.data.data?.supportLock || { locked: true };
                return rejectWithValue(SUPPORT_RECHECK_LOCKED, { supportLock });
            }
            return rejectWithValue(error.response?.data?.message || 'Failed to load question. Please try again.');
        }
    }
);

// Student: Submit answer
export const submitAnswer = createAsyncThunk(
    'practice/submitAnswer',
    async (data, { rejectWithValue }) => {
        try {
            const response = await api.post('/practice/submit', data);
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to submit answer');
        }
    }
);

// ─── Slice ───

const practiceCoreSlice = createSlice({
    name: 'practice',
    initialState: {
        myAssignments: [],
        studentId: null,
        currentQuestion: null,
        lastResult: null,
        practiceStatus: null,
        sessionInfo: null,
        sessionAssignment: null,
        sessionContext: null,
        statusMessage: null,
        studentFirstName: null,
        assignmentInstructions: null,
        suggestRemediation: false,
        loading: false,
        assignmentsLoading: false,
        generating: false,
        submitting: false,
        supportLock: null,
        error: null
    },
    reducers: {
        clearCoreError: (state) => {
            state.error = null;
        },
        clearCurrentQuestion: (state) => {
            state.currentQuestion = null;
            state.lastResult = null;
            state.practiceStatus = null;
            state.statusMessage = null;
            state.sessionContext = null;
            state.sessionAssignment = null;
            state.suggestRemediation = false;
            state.assignmentInstructions = null;
            state.supportLock = null;
            state.error = null;
        },
        clearLastResult: (state) => { state.lastResult = null; }
    },
    extraReducers: (builder) => {
        builder
            // My assignments
            .addCase(fetchMyAssignments.pending, (state) => {
                state.assignmentsLoading = true;
                state.loading = Boolean(state.assignmentsLoading);
                state.error = null;
            })
            .addCase(fetchMyAssignments.fulfilled, (state, action) => {
                state.assignmentsLoading = false;
                state.loading = false;
                state.myAssignments = action.payload.assignments;
                state.studentId = action.payload.studentId;
            })
            .addCase(fetchMyAssignments.rejected, (state, action) => {
                state.assignmentsLoading = false;
                state.loading = false;
                state.error = action.payload;
            })
            // Generate question
            // Keep lastResult while the next question loads so the previous
            // answer/feedback stays on screen if generation fails.
            .addCase(generateQuestion.pending, (state) => {
                state.generating = true;
                state.error = null;
                state.supportLock = null;
            })
            .addCase(generateQuestion.fulfilled, (state, action) => {
                state.generating = false;
                state.practiceStatus = action.payload.status;
                state.statusMessage = action.payload.message || null;
                state.sessionInfo = action.payload.session || null;
                state.sessionAssignment = action.payload.assignment || null;
                state.sessionContext = action.payload.sessionContext || state.sessionContext;
                state.studentFirstName = action.payload.studentFirstName || state.studentFirstName;
                state.assignmentInstructions = action.payload.assignmentInstructions || state.assignmentInstructions;
                state.suggestRemediation = Boolean(action.payload.suggestRemediation);
                state.currentQuestion = action.payload.question || null;
                // Also when no question came back: the finished screen replaces the
                // old feedback, whose "Next Question" would lead nowhere.
                state.lastResult = null;
            })
            .addCase(generateQuestion.rejected, (state, action) => {
                state.generating = false;
                state.error = action.payload;
                state.supportLock = action.meta.supportLock || null;
            })
            // Submit answer
            .addCase(submitAnswer.pending, (state) => { state.submitting = true; state.error = null; })
            .addCase(submitAnswer.fulfilled, (state, action) => {
                state.submitting = false;
                state.lastResult = action.payload;
                state.currentQuestion = null;
                state.practiceStatus = resolvePracticeStatusAfterSubmit(action.payload);
                state.sessionInfo = action.payload.session || state.sessionInfo;
                state.sessionContext = action.payload.sessionContext || state.sessionContext;
                state.studentFirstName = action.payload.studentFirstName || state.studentFirstName;
            })
            .addCase(submitAnswer.rejected, (state, action) => {
                state.submitting = false;
                state.error = action.payload;
            });
    }
});

export const { clearCoreError, clearCurrentQuestion, clearLastResult } = practiceCoreSlice.actions;

// Selectors
export const selectMyAssignments = (state) => state.practice?.myAssignments || [];
export const selectPracticeStudentId = (state) => state.practice?.studentId;
export const selectCurrentQuestion = (state) => state.practice?.currentQuestion;
export const selectLastResult = (state) => state.practice?.lastResult;
export const selectPracticeAssignmentsLoading = (state) => state.practice?.assignmentsLoading || false;
export const selectGenerating = (state) => state.practice?.generating || false;
export const selectSubmitting = (state) => state.practice?.submitting || false;
export const selectPracticeError = (state) => state.practice?.error;
export const selectPracticeSupportLock = (state) => state.practice?.supportLock || null;
export const selectPracticeStatus = (state) => state.practice?.practiceStatus;
export const selectPracticeSessionInfo = (state) => state.practice?.sessionInfo;
export const selectPracticeSessionAssignment = (state) => state.practice?.sessionAssignment || null;
export const selectPracticeStatusMessage = (state) => state.practice?.statusMessage;
export const selectPracticeStudentFirstName = (state) => state.practice?.studentFirstName;
export const selectPracticeAssignmentInstructions = (state) => state.practice?.assignmentInstructions;
export const selectPracticeSuggestRemediation = (state) => state.practice?.suggestRemediation;
export const selectPracticeSessionContext = (state) => state.practice?.sessionContext;

export default practiceCoreSlice.reducer;
