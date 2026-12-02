import { useCallback, useEffect, useState } from 'react';

import curriculumLoopService from '../../services/curriculumLoopService';
import standardService from '../../services/standardService';

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;

/**
 * Loads a gradebook quiz's tagged standards and the subject's standards
 * library, and saves the tags back. Errors surface as text; a failed load
 * never renders as an untagged quiz.
 */
const useAssessmentStandards = ({
  open,
  classId,
  subjectId,
  academicYear,
  assessmentGroupId,
  loadFailedText,
  actionFailedText
}) => {
  const requestKey = open && classId && subjectId && assessmentGroupId
    ? [classId, subjectId, academicYear || '', assessmentGroupId].join(':')
    : '';

  const [result, setResult] = useState({ key: '', tags: null, library: [], error: '' });
  const [refreshToken, setRefreshToken] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!requestKey) return undefined;
    let cancelled = false;

    Promise.all([
      curriculumLoopService.getAssessmentTags({ classId, subjectId, academicYear, assessmentGroupId }),
      standardService.getStandards({ subject: subjectId, isActive: true, limit: 200 })
    ])
      .then(([tags, libraryData]) => {
        if (cancelled) return;
        setResult({
          key: requestKey,
          tags,
          library: Array.isArray(libraryData?.data?.standards) ? libraryData.data.standards : [],
          error: ''
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setResult({
          key: requestKey,
          tags: null,
          library: [],
          error: messageOf(error, loadFailedText)
        });
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, refreshToken, classId, subjectId, academicYear, assessmentGroupId, loadFailedText]);

  const fresh = Boolean(requestKey) && result.key === requestKey;
  const tags = fresh ? result.tags : null;
  const library = fresh ? result.library : [];
  const loading = Boolean(requestKey) && !fresh;
  const error = fresh ? result.error : '';

  const reload = useCallback(() => setRefreshToken((value) => value + 1), []);

  const saveTags = useCallback(async (standards) => {
    setSaving(true);
    setActionError('');
    try {
      const payload = await curriculumLoopService.setAssessmentTags({
        classId,
        subjectId,
        academicYear,
        assessmentGroupId,
        standards
      });
      setResult((current) => ({ ...current, key: requestKey, tags: payload, error: '' }));
      return payload;
    } catch (saveError) {
      setActionError(messageOf(saveError, actionFailedText));
      return null;
    } finally {
      setSaving(false);
    }
  }, [actionFailedText, academicYear, assessmentGroupId, classId, requestKey, subjectId]);

  return {
    tags,
    library,
    loading,
    error,
    reload,
    saving,
    actionError,
    saveTags
  };
};

export default useAssessmentStandards;
