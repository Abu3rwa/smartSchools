import { useState } from 'react';
import { createDefaultGradeForm } from '../constants';

const useGradebookPageState = (students = []) => {
    const [selectedSubject, setSelectedSubject] = useState('');
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
    const [selectedSemester, setSelectedSemester] = useState(1);
    const [grades, setGrades] = useState([]);
    const [gradingScale, setGradingScale] = useState(null);
    const [categoryMaxMarks, setCategoryMaxMarks] = useState({});
    const [loading, setLoading] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('All');

    const [showLearningTraceModal, setShowLearningTraceModal] = useState(false);
    const [selectedStudentForTrace, setSelectedStudentForTrace] = useState(null);
    const [showReteachTaskModal, setShowReteachTaskModal] = useState(false);
    const [selectedObjectiveForTask, setSelectedObjectiveForTask] = useState(null);

    const [formData, setFormData] = useState(() => createDefaultGradeForm(students));

    const resetForm = () => {
        setFormData(createDefaultGradeForm(students));
    };

    return {
        selectedSubject,
        setSelectedSubject,
        selectedMonth,
        setSelectedMonth,
        selectedSemester,
        setSelectedSemester,
        grades,
        setGrades,
        gradingScale,
        setGradingScale,
        categoryMaxMarks,
        setCategoryMaxMarks,
        loading,
        setLoading,
        showAddModal,
        setShowAddModal,
        selectedCategoryFilter,
        setSelectedCategoryFilter,
        showLearningTraceModal,
        setShowLearningTraceModal,
        selectedStudentForTrace,
        setSelectedStudentForTrace,
        showReteachTaskModal,
        setShowReteachTaskModal,
        selectedObjectiveForTask,
        setSelectedObjectiveForTask,
        formData,
        setFormData,
        resetForm
    };
};

export default useGradebookPageState;
