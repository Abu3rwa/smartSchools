import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import readingService from '../../services/readingService.js';
import { registerLazyReducer } from '../lazyReducers';

// Teacher: list texts
export const fetchTexts = createAsyncThunk(
  'reading/fetchTexts',
  async (params, { rejectWithValue }) => {
    try {
      const res = await readingService.getTexts(params);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch texts');
    }
  }
);

// Teacher: get single text
export const fetchTextById = createAsyncThunk(
  'reading/fetchTextById',
  async (textId, { rejectWithValue }) => {
    try {
      const res = await readingService.getTextById(textId);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch text');
    }
  }
);

// Teacher: create assignment
export const createAssignment = createAsyncThunk(
  'reading/createAssignment',
  async (body, { rejectWithValue }) => {
    try {
      const res = await readingService.createAssignment(body);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to create assignment');
    }
  }
);

// Teacher: list assignments
export const fetchTeacherAssignments = createAsyncThunk(
  'reading/fetchTeacherAssignments',
  async (params, { rejectWithValue }) => {
    try {
      const res = await readingService.getTeacherAssignments(params);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch assignments');
    }
  }
);

// Teacher: per-student results for one assignment
export const fetchAssignmentResults = createAsyncThunk(
  'reading/fetchAssignmentResults',
  async (assignmentId, { rejectWithValue }) => {
    try {
      const res = await readingService.getAssignmentResults(assignmentId);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to load reading results');
    }
  }
);

// Teacher: remove an assignment for its students
export const removeAssignment = createAsyncThunk(
  'reading/removeAssignment',
  async (assignmentId, { rejectWithValue }) => {
    try {
      const res = await readingService.removeAssignment(assignmentId);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Failed to remove assignment');
    }
  }
);

// Get simplified content (student or teacher for student)
export const fetchSimplified = createAsyncThunk(
  'reading/fetchSimplified',
  async ({ textId, assignmentId, level }, { rejectWithValue }) => {
    try {
      const res = await readingService.getSimplified(textId, assignmentId, level);
      return res.data.data;
    } catch (err) {
      const data = err.response?.data;
      return rejectWithValue({
        message: data?.message || 'Failed to load text',
        code: data?.code || null,
      });
    }
  }
);

// Student: update progress
export const updateProgress = createAsyncThunk(
  'reading/updateProgress',
  async (body, { rejectWithValue }) => {
    try {
      const res = await readingService.updateProgress(body);
      return res.data.data;
    } catch (err) {
      const data = err.response?.data;
      return rejectWithValue({
        message: data?.message || 'Failed to update progress',
        code: data?.code || null,
        data: data?.data || null,
      });
    }
  }
);

const readingSlice = createSlice({
  name: 'reading',
  initialState: {
    texts: [],
    currentText: null,
    assignments: [],
    assignmentsStatus: 'idle',
    simplifiedContent: null,
    assignmentResults: null,
    loading: false,
    resultsLoading: false,
    error: null,
  },
  reducers: {
    clearSimplifiedContent: (state) => {
      state.simplifiedContent = null;
    },
    clearCurrentText: (state) => {
      state.currentText = null;
    },
    clearAssignmentResults: (state) => {
      state.assignmentResults = null;
    },
    clearError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTexts.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchTexts.fulfilled, (state, { payload }) => {
        state.loading = false;
        state.texts = payload || [];
      })
      .addCase(fetchTexts.rejected, (state, { payload }) => {
        state.loading = false;
        state.error = payload;
      })
      .addCase(fetchTextById.fulfilled, (state, { payload }) => {
        state.currentText = payload;
      })
      .addCase(createAssignment.fulfilled, (state, { payload }) => {
        state.assignments = [payload, ...state.assignments];
      })
      .addCase(fetchTeacherAssignments.pending, (state) => {
        state.assignmentsStatus = 'loading';
      })
      .addCase(fetchTeacherAssignments.fulfilled, (state, { payload }) => {
        state.assignmentsStatus = 'ready';
        state.assignments = payload || [];
      })
      .addCase(fetchTeacherAssignments.rejected, (state) => {
        state.assignmentsStatus = 'failed';
      })
      .addCase(removeAssignment.fulfilled, (state, { payload }) => {
        const target = state.assignments.find(
          (assignment) => String(assignment._id) === String(payload?._id)
        );
        if (target) target.isActive = false;
        const open = state.assignmentResults?.assignment;
        if (open && String(open._id) === String(payload?._id)) open.isActive = false;
      })
      .addCase(removeAssignment.rejected, (state, { payload }) => {
        state.error = payload;
      })
      .addCase(fetchAssignmentResults.pending, (state) => {
        state.resultsLoading = true;
        state.error = null;
      })
      .addCase(fetchAssignmentResults.fulfilled, (state, { payload }) => {
        state.resultsLoading = false;
        state.assignmentResults = payload;
      })
      .addCase(fetchAssignmentResults.rejected, (state, { payload }) => {
        state.resultsLoading = false;
        state.assignmentResults = null;
        state.error = payload;
      })
      .addCase(fetchSimplified.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchSimplified.fulfilled, (state, { payload }) => {
        state.loading = false;
        state.simplifiedContent = payload;
      })
      .addCase(fetchSimplified.rejected, (state, { payload }) => {
        state.loading = false;
        state.error = payload;
      });
  },
});

export const { clearSimplifiedContent, clearCurrentText, clearAssignmentResults, clearError } = readingSlice.actions;
export const selectReadingTexts = (state) => state.reading.texts;
export const selectCurrentReadingText = (state) => state.reading.currentText;
export const selectReadingAssignments = (state) => state.reading.assignments;
export const selectReadingAssignmentsStatus = (state) => state.reading.assignmentsStatus;
export const selectReadingAssignmentResults = (state) => state.reading.assignmentResults;
export const selectReadingResultsLoading = (state) => state.reading.resultsLoading;
export const selectSimplifiedContent = (state) => state.reading.simplifiedContent;
export const selectReadingLoading = (state) => state.reading.loading;
export const selectReadingError = (state) => state.reading.error;

export default registerLazyReducer('reading', readingSlice.reducer);
