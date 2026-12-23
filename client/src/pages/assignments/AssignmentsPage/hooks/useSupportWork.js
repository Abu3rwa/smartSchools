import { useCallback, useEffect, useState } from "react";
import curriculumLoopService from "../../../../services/curriculumLoopService";

const NOT_LOADED = { year: null, items: [], error: false };

/** Practice and quick checks the teacher sent from a support round. */
const useSupportWork = ({ enabled, academicYear }) => {
  const [state, setState] = useState(NOT_LOADED);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    curriculumLoopService
      .listSupportWork({ academicYear })
      .then((data) => {
        if (active)
          setState({ year: academicYear, items: data?.items || [], error: false });
      })
      .catch(() => {
        if (active) setState({ year: academicYear, items: [], error: true });
      });
    return () => {
      active = false;
    };
  }, [enabled, academicYear, reloadToken]);

  const retry = useCallback(() => {
    setState(NOT_LOADED);
    setReloadToken((token) => token + 1);
  }, []);

  const loaded = state.year === academicYear;
  return {
    enabled,
    items: loaded ? state.items : [],
    error: loaded && state.error,
    loading: enabled && !loaded,
    retry,
  };
};

export default useSupportWork;
