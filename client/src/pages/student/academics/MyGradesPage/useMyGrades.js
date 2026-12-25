import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import api from '../../../../config/api';
import { EMPTY_STATE, FIRST_VIEW, changeView, countOf, gradesReducer, moreOf, requestParams } from './myGradesModel';

/** The student's own grades: one request for each view, and "Show more" under the same list. */
const useMyGrades = (year) => {
  const [view, setView] = useState(FIRST_VIEW);
  const [attempt, setAttempt] = useState(0);
  const [state, dispatch] = useReducer(gradesReducer, EMPTY_STATE);
  const lastRequest = useRef(0);

  const { filters } = view;
  const count = countOf(view, year);

  useEffect(() => {
    lastRequest.current += 1;
    const requestId = lastRequest.current;
    dispatch({ type: 'asked', requestId, filters, year });
    api.get('/grades/my-grades', { params: requestParams(filters, year, count), skipErrorToast: true })
      .then((response) => dispatch({ type: 'answered', requestId, count, data: response.data?.data || {} }))
      .catch(() => dispatch({ type: 'failed', requestId }));
  }, [filters, year, count, attempt]);

  const change = useCallback((patch) => setView((current) => changeView(current, patch)), []);
  const showMore = () => {
    if (state.status !== 'loading') setView(moreOf(view, year));
  };
  const reload = useCallback(() => setAttempt((number) => number + 1), []);

  return { ...state, filters, change, showMore, reload };
};

export default useMyGrades;
