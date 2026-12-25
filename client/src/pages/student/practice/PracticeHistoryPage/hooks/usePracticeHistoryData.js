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
import { selectCurrentAcademicYear } from "../../../../../store/slices/uiSlice.js";
import { selectHistoryResultsVisible } from "../../../../../store/slices/practiceHistorySlice.js";
import useStudentWork from "../../../../../hooks/useStudentWork.js";
import { skillOf, titleOf } from "../../../../../utils/studentWork.js";

/** The answers of one practice. Which skill it is comes from the work list. */
export function usePracticeHistoryData() {
  const { assignmentId } = useParams();
  const dispatch = useDispatch();

  const history = useSelector(selectPracticeHistory);
  const mastery = useSelector(selectHistoryMastery);
  const resultsVisible = useSelector(selectHistoryResultsVisible);
  const historyLoading = useSelector(selectPracticeHistoryLoading);
  const academicYear = useSelector(selectCurrentAcademicYear) || "";
  const { items, hasList, loading, error, reload } = useStudentWork(academicYear);

  const item = useMemo(
    () => items.find((row) => String(row.practiceAssignmentId) === assignmentId),
    [items, assignmentId],
  );
  useEffect(() => {
    // My work counts this practice for the whole year, so its answers are asked
    // for by the practice itself, whatever semester is chosen.
    dispatch(fetchPracticeHistory({
      standardId: "assignment",
      params: { academicYear, period: "full_year", assignmentId },
    }));
    return () => {
      dispatch(clearPracticeHistory());
    };
  }, [dispatch, assignmentId, academicYear]);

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
    resultsVisible,
    loading: historyLoading || (!hasList && loading),
    error: !hasList && error,
    reload,
  };
}
