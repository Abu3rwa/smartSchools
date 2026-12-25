import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchPracticeHistory,
  selectPracticeHistory,
  selectHistoryMastery,
  selectPracticeHistoryLoading,
  clearPracticeHistory,
} from "../../../../../store/slices/practiceSlice.js";
import {
  selectCurrentAcademicYear,
  selectSelectedSemester,
} from "../../../../../store/slices/uiSlice.js";
import useStudentWork from "../../../../../hooks/useStudentWork.js";
import { skillOf, titleOf } from "../../../../../utils/studentWork.js";

const FINISHED = ["completed", "mastered"];

/** The answers of one practice. Which skill it is comes from the work list. */
export function usePracticeHistoryData() {
  const { assignmentId } = useParams();
  const dispatch = useDispatch();

  const history = useSelector(selectPracticeHistory);
  const mastery = useSelector(selectHistoryMastery);
  const historyLoading = useSelector(selectPracticeHistoryLoading);
  const academicYear = useSelector(selectCurrentAcademicYear) || "";
  const semester = useSelector(selectSelectedSemester);
  const { items, hasList, loading, error, reload } = useStudentWork(academicYear);

  const item = useMemo(
    () => items.find((row) => String(row.practiceAssignmentId) === assignmentId),
    [items, assignmentId],
  );
  const standardId = item?.standardId || item?.standard?.id || "";
  // The result of this practice, not of every practice on the skill.
  const isFinished = Boolean(item?.practiceProgress?.isComplete)
    || FINISHED.includes(item?.studentProgress?.state);

  useEffect(() => {
    if (!standardId) return undefined;
    dispatch(fetchPracticeHistory({
      standardId,
      params: { academicYear, semester, ...(isFinished ? { assignmentId } : {}) },
    }));
    return () => {
      dispatch(clearPracticeHistory());
    };
  }, [dispatch, assignmentId, standardId, isFinished, academicYear, semester]);

  const assignment = useMemo(() => (item ? {
    title: titleOf(item),
    standard: { name: skillOf(item) },
    assessmentKind: item.assessmentKind,
    practiceProgress: item.practiceProgress,
  } : null), [item]);

  return {
    assignmentId,
    assignment,
    history,
    mastery,
    loading: historyLoading || (!hasList && loading),
    error: !hasList && error,
    reload,
  };
}
