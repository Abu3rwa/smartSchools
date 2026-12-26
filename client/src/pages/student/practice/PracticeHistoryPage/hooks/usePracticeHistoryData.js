import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchPracticeHistory,
  selectPracticeHistory,
  selectHistoryMastery,
  clearPracticeHistory,
} from "../../../../../store/slices/practiceSlice.js";
import { selectCurrentAcademicYear } from "../../../../../store/slices/uiSlice.js";
import { selectHistoryResultsVisible } from "../../../../../store/slices/practiceHistorySlice.js";
import useStudentWork from "../../../../../hooks/useStudentWork.js";
import { isAssessmentAssignment } from "../../../../../utils/studentAssignmentProgress.js";
import { isWorkDone, skillOf, titleOf } from "../../../../../utils/studentWork.js";

/** The answers of one practice. Which skill it is comes from the work list. */
export function usePracticeHistoryData() {
  const { assignmentId } = useParams();
  const dispatch = useDispatch();

  const history = useSelector(selectPracticeHistory);
  const mastery = useSelector(selectHistoryMastery);
  const resultsVisible = useSelector(selectHistoryResultsVisible);
  const academicYear = useSelector(selectCurrentAcademicYear) || "";
  const { items, hasList, loading, error, reload: reloadWork } = useStudentWork(academicYear);
  const [request, setRequest] = useState(0);
  const [reply, setReply] = useState({ key: null, failed: false });
  const key = `${assignmentId}|${academicYear}|${request}`;

  const item = useMemo(
    () => items.find((row) => String(row.practiceAssignmentId) === assignmentId),
    [items, assignmentId],
  );
  useEffect(() => {
    // My work counts this practice for the whole year, so its answers are asked
    // for by the practice itself, whatever semester is chosen.
    const asked = dispatch(fetchPracticeHistory({
      standardId: "assignment",
      params: { academicYear, period: "full_year", assignmentId, limit: 200 },
    }));
    let left = false;
    asked.unwrap()
      .then(() => { if (!left) setReply({ key, failed: false }); })
      .catch(() => { if (!left) setReply({ key, failed: true }); });
    return () => {
      left = true;
      asked.abort();
      dispatch(clearPracticeHistory());
    };
  }, [dispatch, assignmentId, academicYear, key]);

  const reload = useCallback(() => {
    if (error) reloadWork();
    setRequest((count) => count + 1);
  }, [error, reloadWork]);

  const assignment = useMemo(() => (item ? {
    title: titleOf(item),
    standard: { name: skillOf(item) },
    assessmentKind: item.assessmentKind,
    isQuiz: isAssessmentAssignment(item),
    isFinished: Boolean(item.practiceProgress?.isComplete) || isWorkDone(item),
  } : null), [item]);

  return {
    assignmentId,
    assignment,
    history,
    // Skill reached: the practice is done, even with questions left.
    isFinished: Boolean(assignment?.isFinished || mastery?.isMastered),
    resultsVisible,
    loading: reply.key !== key || (!hasList && loading),
    error: (reply.key === key && reply.failed) || (!hasList && error),
    reload,
  };
}
