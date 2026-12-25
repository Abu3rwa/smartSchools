import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api from '../../config/api';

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

// ─── Slice ───

const practiceCoreSlice = createSlice({
    name: 'practice',
    initialState: {
        myAssignments: [],
        studentId: null,
        loading: false,
        assignmentsLoading: false,
        error: null
    },
    reducers: {
        clearCoreError: (state) => {
            state.error = null;
        }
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
            });
    }
});

export const { clearCoreError } = practiceCoreSlice.actions;

// Selectors
export const selectMyAssignments = (state) => state.practice?.myAssignments || [];
export const selectPracticeStudentId = (state) => state.practice?.studentId;
export const selectPracticeAssignmentsLoading = (state) => state.practice?.assignmentsLoading || false;

export default practiceCoreSlice.reducer;
