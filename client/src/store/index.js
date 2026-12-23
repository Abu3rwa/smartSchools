import { combineReducers, configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import classReducer from './slices/classSlice';
import studentReducer from './slices/studentSlice';
import gradeReducer from './slices/gradeSlice';
import subjectReducer from './slices/subjectSlice';
import teacherReducer from './slices/teacherSlice';
import notificationReducer from './slices/notificationSlice';
import lessonReducer from './slices/lessonSlice';
import dashboardReducer from './slices/dashboardSlice';
import schoolReducer from './slices/schoolSlice';
import standardReducer from './slices/standardSlice';
import practiceReducer from './slices/practiceSlice';
import revisionReducer from './slices/revisionSlice';
import departmentReducer from './slices/departmentSlice';
import substitutionsReducer from './slices/substitutionsSlice';
import studentPromotionReducer from './slices/studentPromotionSlice';
import standardAssignmentReducer from './slices/standardAssignmentSlice';
import sbGradebookReducer from './slices/sbGradebookSlice';
import practiceHistoryReducer from './slices/practiceHistorySlice';
import messagesReducer from './slices/messagesSlice';
import studentGroupingReducer from './slices/studentGroupingSlice';
import gradebookConfigReducer from './slices/gradebookConfigSlice';
import gradebookColumnsReducer from './slices/gradebookColumnsSlice';
import formulaReducer from './slices/formulaSlice';
import spreadsheetReducer from './slices/spreadsheetSlice';
import analyticsReducer from './slices/analyticsSlice';
import standardAssessmentReducer from './slices/standardAssessmentSlice';
import uiReducer, {
    fetchSchoolAcademicYear,
    updateSchoolAcademicYear
} from './slices/uiSlice';
import schoolFeaturesReducer from './slices/schoolFeaturesSlice';
import { connectLazyReducers } from './lazyReducers';

const YEAR_SCOPED_SLICE_KEYS = [
    'classes',
    'students',
    'grades',
    'teachers',
    'notifications',
    'lessons',
    'newsletters',
    'dashboard',
    'standards',
    'practice',
    'revision',
    'reading',
    'substitutions',
    'studentPromotion',
    'standardAssignments',
    'sbGradebook',
    'practiceHistory',
    'spelling',
    'gradebookConfig',
    'gradebookColumns',
    'formulas',
    'reportCards',
    'spreadsheet',
    'analytics',
];

const staticReducers = {
    auth: authReducer,
    departments: departmentReducer,
    classes: classReducer,
    students: studentReducer,
    grades: gradeReducer,
    subjects: subjectReducer,
    teachers: teacherReducer,
    notifications: notificationReducer,
    ui: uiReducer,
    lessons: lessonReducer,
    dashboard: dashboardReducer,
    schools: schoolReducer,
    schoolFeatures: schoolFeaturesReducer,
    standards: standardReducer,
    practice: practiceReducer,
    revision: revisionReducer,
    substitutions: substitutionsReducer,
    studentPromotion: studentPromotionReducer,
    standardAssignments: standardAssignmentReducer,
    sbGradebook: sbGradebookReducer,
    practiceHistory: practiceHistoryReducer,
    messages: messagesReducer,
    studentGrouping: studentGroupingReducer,
    gradebookConfig: gradebookConfigReducer,
    gradebookColumns: gradebookColumnsReducer,
    formulas: formulaReducer,
    spreadsheet: spreadsheetReducer,
    analytics: analyticsReducer,
    standardAssessment: standardAssessmentReducer,
};

let appReducer = combineReducers(staticReducers);

const hasAcademicYearChanged = (state, action) => {
    const currentAcademicYear = state?.ui?.currentAcademicYear;
    if (!currentAcademicYear) return false;

    if (action.type === 'ui/setCurrentAcademicYear') {
        return action.payload && action.payload !== currentAcademicYear;
    }

    if (action.type === fetchSchoolAcademicYear.fulfilled.type) {
        return action.payload && action.payload !== currentAcademicYear;
    }

    if (action.type === updateSchoolAcademicYear.fulfilled.type) {
        return action.payload && action.payload !== currentAcademicYear;
    }

    return false;
};

const rootReducer = (state, action) => {
    if (state && hasAcademicYearChanged(state, action)) {
        const nextState = { ...state };
        YEAR_SCOPED_SLICE_KEYS.forEach((sliceKey) => {
            delete nextState[sliceKey];
        });
        return appReducer(nextState, action);
    }

    return appReducer(state, action);
};

export const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({
            serializableCheck: {
                ignoredActions: ['persist/PERSIST', 'persist/REHYDRATE']
            }
        })
});

const activeReducers = { ...staticReducers };

connectLazyReducers((key, reducer) => {
    if (activeReducers[key] === reducer) return;
    activeReducers[key] = reducer;
    appReducer = combineReducers(activeReducers);
    // Same root reducer, but this runs it once so the new slice has its state.
    store.replaceReducer(rootReducer);
});

export default store;
