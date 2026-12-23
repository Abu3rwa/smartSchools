import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import classService from '../../services/classService';
import api from '../../config/api';
import { isListCurrent, listOwner, startListRequest } from '../../utils/listRequest';

const EMPTY_STUDENTS = [];

const normalizeClassesPayload = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.classes)) return payload.classes;
  if (Array.isArray(payload?.data?.classes)) return payload.data.classes;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const normalizeClassesPagination = (payload) => {
  if (payload?.pagination && typeof payload.pagination === 'object') return payload.pagination;
  if (payload?.data?.pagination && typeof payload.data.pagination === 'object') return payload.data.pagination;
  return null;
};

// Rejects with the server's message (already in the user's language) when
// there is one; otherwise the page shows its own translated text.
export const CLASSES_LOAD_FAILED = 'classes_load_failed';

export const fetchClasses = createAsyncThunk('classes/fetchClasses', async (params = {}, { rejectWithValue }) => {
  try {
    return await classService.getClasses(params);
  } catch (error) {
    return rejectWithValue(error?.response?.data?.message || CLASSES_LOAD_FAILED);
  }
}, {
  getPendingMeta: (_, { getState }) => ({ owner: listOwner(getState()) })
});

/** Loads the class list only when the store does not already hold (or await) it. */
export const ensureClasses = (params) => (dispatch, getState) => {
  const state = getState();
  if (isListCurrent(state.classes.listRequest, { owner: listOwner(state), params })) return;
  dispatch(fetchClasses(params));
};

export const fetchClass = createAsyncThunk(
  'classes/fetchClass',
  async (classId, { rejectWithValue }) => {
    try {
      const response = await classService.getClass(classId);
      return response;
    } catch (error) {
      return rejectWithValue({
        status: error.response?.status ?? 0,
        message: error.response?.data?.message || error.message || 'Failed to load class'
      });
    }
  }
);

// Alias for backward compatibility if any
export const fetchSingleClass = fetchClass;

export const createClass = createAsyncThunk('classes/createClass', async (newClass, { rejectWithValue }) => {
  try {
    const response = await classService.createClass(newClass);
    return response;
  } catch (error) {
    const validationMessages = error.response?.data?.errors
      ?.map((item) => item.message)
      .filter(Boolean);
    return rejectWithValue(
      validationMessages?.join(', ')
        || error.response?.data?.message
        || error.message
        || 'Failed to create class'
    );
  }
});

export const deleteClass = createAsyncThunk(
  'classes/deleteClass',
  async ({ id, deleteMode, confirmName }, { rejectWithValue }) => {
    try {
      await classService.deleteClass(id, { deleteMode, confirmName });
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || null);
    }
  }
);

export const updateClass = createAsyncThunk(
  'classes/updateClass',
  async ({ id, data }) => {
    const response = await classService.updateClass(id, data);
    return response;
  }
);

export const addSubjectToClass = createAsyncThunk(
  'classes/addSubjectToClass',
  async ({ classId, subjectId, teacherId }, { rejectWithValue }) => {
    try {
      const response = await classService.addSubjectToClass(classId, subjectId, teacherId);
      return response.data?.class || response.data || response;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to add subject');
    }
  }
);

export const removeSubjectFromClass = createAsyncThunk(
  'classes/removeSubjectFromClass',
  async ({ classId, subjectId }, { rejectWithValue }) => {
    try {
      const response = await classService.removeSubjectFromClass(classId, subjectId);
      return response.data?.class || response.data || response;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to remove subject');
    }
  }
);

export const fetchClassAnalytics = createAsyncThunk(
  'classes/fetchClassAnalytics',
  async ({ classId, academicYear }, { rejectWithValue }) => {
    try {
      const response = await api.get(`/classes/${classId}/analytics`, { params: { academicYear } });
      return response.data?.data || response.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch analytics');
    }
  }
);

export const fetchClassInsights = createAsyncThunk(
  'classes/fetchClassInsights',
  async (params, { rejectWithValue }) => {
    try {
      const { classId, ...rest } = params;
      const response = await api.get(`/classes/${classId}/insights`, { params: rest });
      return response.data?.data || response.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to generate insights');
    }
  }
);

export const enrollStudentsInClass = createAsyncThunk(
  'classes/enrollStudentsInClass',
  async ({ classId, studentIds }, { rejectWithValue }) => {
    try {
      const response = await classService.enrollStudentsInClass(classId, studentIds);
      return { classId, response };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to enroll students');
    }
  }
);

export const unenrollStudentFromClass = createAsyncThunk(
  'classes/unenrollStudentFromClass',
  async ({ classId, studentId }, { rejectWithValue }) => {
    try {
      await classService.unenrollStudentFromClass(classId, studentId);
      return { classId, studentId };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || 'Failed to remove student');
    }
  }
);

const CLASS_WRITES = new Set([
  createClass,
  deleteClass,
  updateClass,
  addSubjectToClass,
  removeSubjectFromClass,
  enrollStudentsInClass,
  unenrollStudentFromClass
].map((thunk) => thunk.fulfilled.type));

const initialState = {
  classes: [],
  pagination: null,
  selectedClass: null,
  status: 'idle',
  error: null,
  classesRequestId: null,
  listRequest: null,
  detailStatus: 'idle',
  detailError: null,
  detailClassId: null,
  detailRequestId: null,
  analytics: null,
  analyticsLoading: false,
  insights: null,
  insightsLoading: false
};

const classesSlice = createSlice({
  name: 'classes',
  initialState,
  reducers: {
    clearClassAnalyticsData: (state) => {
      state.analytics = null;
      state.insights = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchClasses.pending, (state, action) => {
        state.status = 'loading';
        state.error = null;
        state.classesRequestId = action.meta.requestId;
        state.listRequest = startListRequest(action.meta);
      })
      .addCase(fetchClasses.fulfilled, (state, action) => {
        if (state.classesRequestId !== action.meta.requestId) return;
        state.status = 'succeeded';
        state.classes = normalizeClassesPayload(action.payload);
        state.pagination = normalizeClassesPagination(action.payload);
        state.classesRequestId = null;
        if (state.listRequest) state.listRequest.loadedAt = Date.now();
      })
      .addCase(fetchClasses.rejected, (state, action) => {
        if (state.classesRequestId !== action.meta.requestId) return;
        state.status = 'failed';
        state.error = action.payload || CLASSES_LOAD_FAILED;
        state.classesRequestId = null;
        state.listRequest = null;
      })
      .addCase(fetchClass.pending, (state, action) => {
        state.detailRequestId = action.meta.requestId;
        state.detailStatus = 'loading';
        state.detailError = null;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchClass.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.status = 'succeeded';
        const data = action.payload?.data || action.payload;
        const cls = data.class || data;
        state.selectedClass = {
          ...cls,
          students: data.students || cls.students || []
        };
        state.detailClassId = state.selectedClass._id ?? null;
        state.detailStatus = 'ready';
      })
      .addCase(fetchClass.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        const statusCode = action.payload?.status;
        state.detailStatus = statusCode === 404
          ? 'notFound'
          : statusCode === 403
            ? 'forbidden'
            : 'error';
        state.detailError = action.payload?.message || action.error.message;
        state.status = 'failed';
        state.error = state.detailError;
      })
      .addCase(createClass.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(createClass.fulfilled, (state, action) => {
        state.status = 'succeeded';
        const newCls = action.payload?.data?.class || action.payload?.class || action.payload;
        if (newCls && newCls._id) {
          state.classes.push(newCls);
        }
      })
      // A failed create is shown by the page's toast; it must not turn the
      // class list itself into a "couldn't load" state.
      .addCase(createClass.rejected, () => {})
      .addCase(deleteClass.fulfilled, (state, action) => {
        state.classes = state.classes.filter(
          (classItem) => classItem._id !== action.payload
        );
      })
      .addCase(updateClass.fulfilled, (state, action) => {
        const updatedCls = action.payload?.data?.class || action.payload?.class || action.payload;
        if (updatedCls && updatedCls._id) {
          const index = state.classes.findIndex(
            (classItem) => classItem._id === updatedCls._id
          );
          if (index !== -1) {
            state.classes[index] = updatedCls;
          }
          if (state.selectedClass && state.selectedClass._id === updatedCls._id) {
            state.selectedClass = {
              ...updatedCls,
              students: updatedCls.students || state.selectedClass.students || []
            };
          }
        }
      })
      .addCase(addSubjectToClass.fulfilled, (state, action) => {
        if (state.selectedClass && state.selectedClass._id === action.payload?._id) {
          state.selectedClass = {
            ...action.payload,
            students: action.payload.students || state.selectedClass.students || []
          };
        }
      })
      .addCase(removeSubjectFromClass.fulfilled, (state, action) => {
        if (state.selectedClass && state.selectedClass._id === action.payload?._id) {
          state.selectedClass = {
            ...action.payload,
            students: action.payload.students || state.selectedClass.students || []
          };
        }
      })
      .addCase(fetchClassAnalytics.pending, (state) => {
        state.analyticsLoading = true;
      })
      .addCase(fetchClassAnalytics.fulfilled, (state, action) => {
        state.analyticsLoading = false;
        state.analytics = action.payload;
      })
      .addCase(fetchClassAnalytics.rejected, (state) => {
        state.analyticsLoading = false;
      })
      .addCase(fetchClassInsights.pending, (state) => {
        state.insightsLoading = true;
      })
      .addCase(fetchClassInsights.fulfilled, (state, action) => {
        state.insightsLoading = false;
        state.insights = action.payload;
      })
      .addCase(fetchClassInsights.rejected, (state) => {
        state.insightsLoading = false;
      })
      .addCase(unenrollStudentFromClass.fulfilled, (state, action) => {
        if (state.selectedClass) {
          state.selectedClass.students = (state.selectedClass.students || []).filter(
            (s) => s._id !== action.payload.studentId
          );
        }
      })
      // A changed class or roster makes the stored list out of date.
      .addMatcher((action) => CLASS_WRITES.has(action.type), (state) => {
        state.listRequest = null;
      });
  },
});

export const { clearClassAnalyticsData } = classesSlice.actions;

export const selectClasses = (state) =>
  Array.isArray(state?.classes?.classes) ? state.classes.classes : [];

export const selectClassesPagination = (state) => state.classes.pagination;

export const selectCurrentClass = (state) => state.classes.selectedClass;
export const selectClassStudents = (state) => state.classes.selectedClass?.students || EMPTY_STUDENTS;
export const selectClassesLoading = (state) => state.classes.status === 'loading';
export const selectClassesError = (state) => state.classes.error;
export const selectClassDetailStatus = (state) => state.classes.detailStatus;
export const selectClassDetailError = (state) => state.classes.detailError;
export const selectClassDetailId = (state) => state.classes.detailClassId;

export const selectClassAnalytics = (state) => state.classes.analytics;
export const selectClassInsights = (state) => state.classes.insights;
export const selectClassAnalyticsLoading = (state) => state.classes.analyticsLoading;
export const selectClassInsightsLoading = (state) => state.classes.insightsLoading;

export default classesSlice.reducer;
