import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api, { sharedGet } from '../../config/api';
import { isListCurrent, listOwner, startListRequest } from '../../utils/listRequest';

// Async thunks
export const fetchSubjects = createAsyncThunk(
    'subjects/fetchSubjects',
    async (params = {}, { rejectWithValue }) => {
        try {
            const response = await sharedGet('/subjects', { params });
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to fetch subjects');
        }
    },
    {
        getPendingMeta: (_, { getState }) => ({ owner: listOwner(getState()) })
    }
);

/** Loads the subject list only when the store does not already hold (or await) it. */
export const ensureSubjects = (params) => (dispatch, getState) => {
    const state = getState();
    if (isListCurrent(state.subjects.listRequest, { owner: listOwner(state), params })) return;
    dispatch(fetchSubjects(params));
};

export const fetchSubjectsByGrade = createAsyncThunk(
    'subjects/fetchByGrade',
    async (grade, { rejectWithValue }) => {
        try {
            const response = await api.get(`/subjects/grade/${grade}`);
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to fetch subjects');
        }
    }
);

export const createSubject = createAsyncThunk(
    'subjects/createSubject',
    async (subjectData, { rejectWithValue }) => {
        try {
            const response = await api.post('/subjects', subjectData);
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to create subject');
        }
    }
);

export const updateSubject = createAsyncThunk(
    'subjects/updateSubject',
    async ({ id, data }, { rejectWithValue }) => {
        try {
            const response = await api.put(`/subjects/${id}`, data);
            return response.data.data;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to update subject');
        }
    }
);

export const deleteSubject = createAsyncThunk(
    'subjects/deleteSubject',
    async (id, { rejectWithValue }) => {
        try {
            await api.delete(`/subjects/${id}`);
            return id;
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || 'Failed to delete subject');
        }
    }
);

const SUBJECT_WRITES = new Set(
    [createSubject, updateSubject, deleteSubject].map((thunk) => thunk.fulfilled.type)
);

const subjectSlice = createSlice({
    name: 'subjects',
    initialState: {
        subjects: [],
        pagination: null,
        gradeSubjects: [],
        listRequest: null,
        loading: false,
        error: null
    },
    reducers: {
        clearError: (state) => {
            state.error = null;
        }
    },
    extraReducers: (builder) => {
        builder
            // Fetch subjects
            .addCase(fetchSubjects.pending, (state, action) => {
                state.loading = true;
                state.error = null;
                state.listRequest = startListRequest(action.meta);
            })
            .addCase(fetchSubjects.fulfilled, (state, action) => {
                state.loading = false;
                state.subjects = action.payload?.subjects || [];
                state.pagination = action.payload?.pagination || null;
                if (state.listRequest?.requestId === action.meta.requestId) {
                    state.listRequest.loadedAt = Date.now();
                }
            })
            .addCase(fetchSubjects.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
                state.listRequest = null;
            })
            // Fetch by grade
            .addCase(fetchSubjectsByGrade.fulfilled, (state, action) => {
                state.gradeSubjects = action.payload.subjects;
            })
            // Create subject
            .addCase(createSubject.fulfilled, (state, action) => {
                state.subjects.push(action.payload.subject);
            })
            // Update subject
            .addCase(updateSubject.fulfilled, (state, action) => {
                const index = state.subjects.findIndex(s => s._id === action.payload.subject._id);
                if (index !== -1) {
                    state.subjects[index] = action.payload.subject;
                }
            })
            // Delete subject
            .addCase(deleteSubject.fulfilled, (state, action) => {
                state.subjects = state.subjects.filter(s => s._id !== action.payload);
            })
            // A saved subject makes the stored list out of date.
            .addMatcher((action) => SUBJECT_WRITES.has(action.type), (state) => {
                state.listRequest = null;
            });
    }
});

export const { clearError } = subjectSlice.actions;

// Selectors
export const selectSubjects = (state) => state.subjects.subjects;
export const selectSubjectsPagination = (state) => state.subjects.pagination;
export const selectGradeSubjects = (state) => state.subjects.gradeSubjects;
export const selectSubjectsLoading = (state) => state.subjects.loading;
export const selectSubjectsError = (state) => state.subjects.error;

export default subjectSlice.reducer;
