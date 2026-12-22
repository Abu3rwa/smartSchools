import { useEffect, useState } from "react";
import api from "../../../config/api";

/** The students of one class who can sign in, by the id live lessons use. */
const useClassStudents = (classId) => {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState({ key: "", students: [], failed: false });
  const key = `${classId}:${attempt}`;

  useEffect(() => {
    if (!classId) return undefined;
    let cancelled = false;
    api.get("/live/groups", { params: { classId } })
      .then((response) => {
        if (!cancelled) setLoaded({ key, students: response.data?.data?.students || [], failed: false });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, students: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [classId, key]);

  const isCurrent = loaded.key === key;
  return {
    students: isCurrent ? loaded.students : [],
    loading: !isCurrent,
    failed: isCurrent && loaded.failed,
    retry: () => setAttempt((value) => value + 1),
  };
};

export default useClassStudents;
