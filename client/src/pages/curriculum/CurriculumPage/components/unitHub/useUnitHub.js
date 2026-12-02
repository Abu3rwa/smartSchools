import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { linkSourceFor } from './unitAssessmentsPresentation.js';

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;

/**
 * Loads a unit hub (standards, linked assessments, resources) and exposes
 * mutations that reload it. Errors surface as text; a failed load never
 * renders as an empty hub.
 */
const useUnitHub = ({
  open,
  classId,
  subjectId,
  academicYear,
  unitKey,
  loadFailedText,
  actionFailedText
}) => {
  const requestKey = open && unitKey && classId && subjectId
    ? [classId, subjectId, academicYear || '', unitKey].join(':')
    : '';

  const [result, setResult] = useState({ key: '', hub: null, error: '' });
  const [refreshToken, setRefreshToken] = useState(0);
  const [mutating, setMutating] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!requestKey) return undefined;
    let cancelled = false;

    curriculumLoopService
      .getUnitHub({ classId, subjectId, academicYear, unitKey })
      .then((hub) => {
        if (!cancelled) setResult({ key: requestKey, hub, error: '' });
      })
      .catch((error) => {
        if (!cancelled) setResult({ key: requestKey, hub: null, error: messageOf(error, loadFailedText) });
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, refreshToken, classId, subjectId, academicYear, unitKey, loadFailedText]);

  const fresh = Boolean(requestKey) && result.key === requestKey;
  const hub = fresh ? result.hub : null;
  const loading = Boolean(requestKey) && !fresh;
  const error = fresh ? result.error : '';

  const reload = useCallback(() => setRefreshToken((value) => value + 1), []);
  const clearActionError = useCallback(() => setActionError(''), []);

  const runMutation = useCallback(async (action) => {
    setMutating(true);
    setActionError('');
    try {
      await action();
      setRefreshToken((value) => value + 1);
      return true;
    } catch (mutationError) {
      setActionError(messageOf(mutationError, actionFailedText));
      return false;
    } finally {
      setMutating(false);
    }
  }, [actionFailedText]);

  const linkAssessment = useCallback((payload) => runMutation(
    () => curriculumLoopService.linkUnitAssessment({ classId, subjectId, academicYear, unitKey, payload })
  ), [runMutation, classId, subjectId, academicYear, unitKey]);

  const unlinkAssessment = useCallback((linkId) => runMutation(
    () => curriculumLoopService.unlinkUnitAssessment({ unitKey, linkId })
  ), [runMutation, unitKey]);

  // Relabeling a role is optional. When the assessment is already linked, the
  // existing link is removed first so the new role does not collide with it.
  const setAssessmentRole = useCallback((item, role) => {
    const sourceType = linkSourceFor(item?.sourceType);
    if (!sourceType) return Promise.resolve(false);
    return runMutation(async () => {
      if (item.linked && item.linkId) {
        await curriculumLoopService.unlinkUnitAssessment({ unitKey, linkId: item.linkId });
      }
      const payload = sourceType === 'standard_assignment'
        ? { role, sourceType, standardAssignmentId: item.sourceId }
        : sourceType === 'gradebook_assessment'
          ? { role, sourceType, assessmentGroupId: item.sourceId }
          : { role, sourceType, formAssignmentId: item.sourceId };
      await curriculumLoopService.linkUnitAssessment({ classId, subjectId, academicYear, unitKey, payload });
    });
  }, [runMutation, unitKey, classId, subjectId, academicYear]);

  // Reset drops the stored role so the assessment falls back to its type-derived role.
  const resetAssessmentRole = useCallback((item) => {
    if (!item?.linked || !item.linkId) return Promise.resolve(false);
    return runMutation(() => curriculumLoopService.unlinkUnitAssessment({ unitKey, linkId: item.linkId }));
  }, [runMutation, unitKey]);

  const addResource = useCallback((payload) => runMutation(
    () => curriculumLoopService.addUnitResource({ classId, subjectId, academicYear, unitKey, payload })
  ), [runMutation, classId, subjectId, academicYear, unitKey]);

  const removeResource = useCallback((resourceId) => runMutation(
    () => curriculumLoopService.removeUnitResource({ unitKey, resourceId })
  ), [runMutation, unitKey]);

  return {
    hub,
    loading,
    error,
    actionError,
    clearActionError,
    mutating,
    reload,
    linkAssessment,
    unlinkAssessment,
    setAssessmentRole,
    resetAssessmentRole,
    addResource,
    removeResource
  };
};

export default useUnitHub;
