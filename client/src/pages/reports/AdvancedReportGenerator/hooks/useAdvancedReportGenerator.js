import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { ensureClasses, selectClasses } from '@/store/slices/classSlice';
import { ensureSubjects, selectSubjects } from '@/store/slices/subjectSlice';
import { selectCurrentAcademicYear } from '@/store/slices/uiSlice';
import api from '../../../../config/api';
import { printEndpoint, printableErrorText } from '../../../../utils/printDocument';
import { createDefaultFormData, DRAFT_STATUSES } from '../constants';
import { sameRecipients } from '../utils/recipientList';
import { buildRequestedLanguages, toLegacyLanguageValue } from '../../../../constants/aiLanguages';

// One generation can make up to three sequential AI calls (content, Arabic
// correction, content retry); the shared 60 s client timeout cut it off while
// the server was still working. The generic interceptor toast is suppressed so
// this screen can say what a timeout actually means.
const GENERATE_REQUEST_OPTIONS = { timeout: 180000, skipErrorToast: true };

const CANCELLABLE_STATUSES = [
  DRAFT_STATUSES.DRAFT,
  DRAFT_STATUSES.APPROVED,
  DRAFT_STATUSES.FAILED
];

// Everything that shapes a generated report. When any of it changes, the draft
// on screen no longer describes the report the teacher is asking for.
const buildGenerationKey = (formData) => JSON.stringify({
  classId: formData.classId,
  studentId: formData.studentId,
  subjectId: formData.subjectId,
  reportType: formData.reportType,
  dateRange: formData.dateRange,
  primaryLanguage: formData.primaryLanguage,
  secondaryLanguage: formData.secondaryLanguage,
  customPrompt: formData.customPrompt,
  profileId: formData.profileId,
  sources: [...formData.sources].sort(),
  sections: formData.sections.map((s) => [s.key, s.enabled, s.maxWords])
});

// The Gradebook's AI action hands off this month and academic year.
const monthRange = (month, academicYear) => {
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const now = new Date();
  const [startYear, endYear] = String(academicYear || '').split('-').map(Number);
  const year = Number.isFinite(startYear) && Number.isFinite(endYear)
    ? (month >= 8 ? startYear : endYear)
    : now.getFullYear();
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10)
  };
};

const dateInputValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const newIdempotencyKey = () => (
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
);

const useAdvancedReportGenerator = () => {
  const { t } = useTranslation(['reportGenerator']);
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const classes = useSelector(selectClasses);
  const subjects = useSelector(selectSubjects);
  const academicYear = useSelector(selectCurrentAcademicYear);

  const [formData, setFormData] = useState(createDefaultFormData);
  const [step, setStep] = useState(1);
  // Counts arrivals at a step, so the page can scroll up and move focus even
  // when the step number stays the same (opening a draft from the review step).
  const [arrival, setArrival] = useState(0);
  // A draft named in the address opens on review; nothing else shows until then.
  const [openingDraft, setOpeningDraft] = useState(() => Boolean(searchParams.get('draft')));
  const [generating, setGenerating] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [draftStatus, setDraftStatus] = useState(null);
  const [dataExpanded, setDataExpanded] = useState(true);
  const [profiles, setProfiles] = useState([]);
  const [profilesError, setProfilesError] = useState(null);
  const [prefilledProfile, setPrefilledProfile] = useState(null);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [emailPreview, setEmailPreview] = useState(null);
  const [emailPreviewLoading, setEmailPreviewLoading] = useState(false);
  const [sendError, setSendError] = useState(null);
  const [deliveryInfo, setDeliveryInfo] = useState(null);
  const [draftSettings, setDraftSettings] = useState('recorded');
  const [showDrafts, setShowDrafts] = useState(false);
  const [draftsList, setDraftsList] = useState([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftsError, setDraftsError] = useState(null);
  const [draftFilters, setDraftFilters] = useState({ status: '', studentId: '' });
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  // R18: what each source would contribute, checked without AI or a draft.
  const [evidencePreview, setEvidencePreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  // Students this page has met, by id: the picker returns names only, the full
  // record (with the family's addresses) is read when the review step needs it.
  const [studentRecords, setStudentRecords] = useState({});
  // Tracks the server revision so a stale tab cannot overwrite newer edits.
  const revisionRef = useRef(0);
  // The last complete request, so a timeout retry cannot create a second draft.
  const idempotencyKeyRef = useRef(null);
  // The form as it was when the on-screen draft was generated or opened.
  const draftFormRef = useRef(null);
  const bootstrappedRef = useRef(false);
  // Set in the same tick as the click, before the disabled buttons are drawn.
  const busyRef = useRef(false);

  const begin = useCallback(() => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setGenerating(true);
    return true;
  }, []);

  const finish = useCallback(() => {
    busyRef.current = false;
    setGenerating(false);
  }, []);

  const arriveAt = useCallback((target) => {
    setStep(target);
    setArrival((count) => count + 1);
  }, []);

  const writeDraftParam = useCallback((draftId) => {
    const next = new URLSearchParams(window.location.search);
    if (draftId) next.set('draft', draftId);
    else next.delete('draft');
    setSearchParams(next, { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    // The layout asks for the same lists; these only send what is missing.
    dispatch(ensureClasses(academicYear ? { academicYear } : undefined));
    dispatch(ensureSubjects({ limit: 'all' }));
  }, [dispatch, academicYear]);

  useEffect(() => {
    let active = true;
    setProfilesError(null);
    api.get('/reports/profiles', {
      params: formData.classId ? { classId: formData.classId } : {}
    }).then((res) => {
      if (!active) return;
      if (res.data?.success) {
        setProfiles(res.data.data || []);
      } else {
        // A refused request is not "no templates": say so and drop the stale list.
        setProfiles([]);
        setProfilesError(res.data?.message || '');
      }
    }).catch((err) => {
      if (!active) return;
      setProfiles([]);
      setProfilesError(err.response?.data?.message || err.message || '');
    });
    return () => { active = false; };
  }, [formData.classId]);

  // The server resolves which template applies to this class (class > teacher >
  // school). Its values pre-fill the form, but an explicit template choice
  // always wins over the automatic one.
  useEffect(() => {
    let active = true;
    if (!formData.classId) {
      setPrefilledProfile(null);
      return () => { active = false; };
    }
    api.get('/reports/profiles/effective', { params: { classId: formData.classId } })
      .then((res) => {
        if (!active || !res.data?.success || !res.data?.data) return;
        const profile = res.data.data;
        setPrefilledProfile({ id: profile._id, name: profile.name });
        setFormData((prev) => {
          if (prev.profileId) return prev;
          return {
            ...prev,
            sources: profile.sources ?? prev.sources,
            sections: Array.isArray(profile.sections) && profile.sections.length
              ? profile.sections.map((section) => ({
                key: section.key,
                enabled: section.enabled !== false,
                maxWords: section.maxWords
              }))
              : prev.sections,
            primaryLanguage: profile.defaultLanguage || prev.primaryLanguage,
            secondaryLanguage: profile.secondaryLanguage || ''
          };
        });
      })
      .catch(() => {
        if (active) setPrefilledProfile(null);
      });
    return () => { active = false; };
  }, [formData.classId]);

  const rememberStudent = useCallback((student) => {
    if (!student?._id) return;
    setStudentRecords((prev) => ({
      ...prev,
      [String(student._id)]: { ...prev[String(student._id)], ...student }
    }));
  }, []);

  const fetchStudentById = useCallback(async (studentId) => {
    if (!studentId) return null;
    try {
      const response = await api.get(`/students/${studentId}`, { skipErrorToast: true });
      const found = response.data?.success ? response.data.data?.student : null;
      if (found) rememberStudent({ ...found, complete: true });
      return found;
    } catch {
      return null;
    }
  }, [rememberStudent]);

  const studentRecord = formData.studentId
    ? (studentRecords[String(formData.studentId)] || null)
    : null;
  const needsFullRecord = step === 3 && !draft && Boolean(formData.studentId) && !studentRecord?.complete;
  const [recordFailedFor, setRecordFailedFor] = useState(null);

  // The review step names every address, which the picker's list leaves out.
  useEffect(() => {
    if (!needsFullRecord) return undefined;
    let active = true;
    const studentId = formData.studentId;
    setRecordFailedFor(null);
    fetchStudentById(studentId).then((found) => {
      if (active && !found) setRecordFailedFor(studentId);
    });
    return () => { active = false; };
  }, [needsFullRecord, formData.studentId, fetchStudentById]);

  const handlePickStudent = useCallback((student) => {
    if (!student?._id) return;
    rememberStudent(student);
    setFormData((prev) => ({ ...prev, studentId: String(student._id) }));
  }, [rememberStudent]);

  const handleClearStudent = useCallback(() => {
    setFormData((prev) => ({ ...prev, studentId: '' }));
  }, []);

  // Everything that shapes a generated report. When any of it changes, the
  // draft on screen no longer describes the report the teacher is asking for,
  // so it has to be cleared — otherwise a sent report keeps saying "✓ Report
  // sent successfully" after the teacher switches to another student.
  // Recipients and the teacher remark are excluded: they are edited in place
  // on an existing draft instead of requiring a new generation.
  const generationKey = useMemo(() => buildGenerationKey(formData), [formData]);

  const lastGenerationKey = useRef(generationKey);

  const resetGeneratedReport = useCallback(() => {
    setReport(null);
    setDraft(null);
    setDraftStatus(null);
    setEmailPreview(null);
    setSendError(null);
    setDeliveryInfo(null);
    setError(null);
    setDraftSettings('recorded');
    setEvidencePreview(null);
    setPreviewError(null);
    revisionRef.current = 0;
    idempotencyKeyRef.current = null;
    draftFormRef.current = null;
    writeDraftParam(null);
  }, [writeDraftParam]);

  useEffect(() => {
    if (lastGenerationKey.current === generationKey) return;
    // Settings changed while a draft is on screen: the draft would be orphaned
    // and its unsaved edits lost, so ask first and keep the old form if refused.
    const snapshot = draftFormRef.current;
    if (snapshot) {
      if (!window.confirm(t('discardDraftConfirm'))) {
        lastGenerationKey.current = snapshot.key;
        setFormData((prev) => ({
          ...snapshot.formData,
          recipients: prev.recipients,
          teacherRemark: prev.teacherRemark
        }));
        return;
      }
    }
    lastGenerationKey.current = generationKey;
    resetGeneratedReport();
  }, [generationKey, resetGeneratedReport, t]);

  const handleInputChange = useCallback((event) => {
    const { name, value, type, checked } = event.target;

    if (type === 'checkbox') {
      if (name.includes('recipients.')) {
        const recipientField = name.split('.')[1];
        setFormData((prev) => ({
          ...prev,
          recipients: { ...prev.recipients, [recipientField]: checked }
        }));
      } else if (name === 'sources') {
        setFormData((prev) => {
          const sources = checked
            ? [...prev.sources, value]
            : prev.sources.filter((s) => s !== value);
          return { ...prev, sources };
        });
      } else if (name.startsWith('sections.')) {
        const parts = name.split('.');
        const idx = parseInt(parts[1], 10);
        const field = parts[2];
        setFormData((prev) => {
          const sections = [...prev.sections];
          sections[idx] = { ...sections[idx], [field]: checked };
          return { ...prev, sections };
        });
      } else {
        setFormData((prev) => ({ ...prev, [name]: checked }));
      }
      return;
    }

    if (name.includes('dateRange.')) {
      const dateField = name.split('.')[1];
      setFormData((prev) => ({
        ...prev,
        dateRange: { ...prev.dateRange, [dateField]: value }
      }));
      return;
    }

    if (name.startsWith('sections.')) {
      const parts = name.split('.');
      const idx = parseInt(parts[1], 10);
      const field = parts[2];
      setFormData((prev) => {
        const sections = [...prev.sections];
        sections[idx] = { ...sections[idx], [field]: field === 'enabled' ? checked : value };
        return { ...prev, sections };
      });
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'classId' ? { studentId: '' } : {})
    }));
  }, []);

  const handleProfileSelect = useCallback((profileId) => {
    if (!profileId) {
      setFormData((prev) => ({ ...prev, profileId: '' }));
      return;
    }
    const profile = profiles.find((p) => p._id === profileId);
    if (!profile) return;
    setPrefilledProfile(null);
    setFormData((prev) => ({
      ...prev,
      profileId,
      // An explicitly empty source list on the template is intentional.
      sources: profile.sources ?? prev.sources,
      sections: profile.sections?.length ? profile.sections : prev.sections,
      primaryLanguage: profile.defaultLanguage || prev.primaryLanguage,
      secondaryLanguage: profile.secondaryLanguage || ''
    }));
  }, [profiles]);

  // The server renders this with the same code path the send uses, so what the
  // teacher reviews is byte-for-byte what the family receives.
  const loadEmailPreview = useCallback(async (draftId) => {
    if (!draftId) {
      setEmailPreview(null);
      return;
    }
    setEmailPreviewLoading(true);
    try {
      const response = await api.get(`/reports/drafts/${draftId}/email-preview`);
      setEmailPreview(response.data?.success ? response.data.data : null);
    } catch {
      setEmailPreview(null);
    } finally {
      setEmailPreviewLoading(false);
    }
  }, []);

  // A saved draft becomes the workspace: its configuration fills the form when
  // the R10 snapshot exists; older drafts keep the defaults and say so.
  const applyDraftToWorkspace = useCallback((loaded) => {
    const config = loaded?.config || null;
    const loadedStudent = loaded?.student;
    const studentId = loadedStudent?._id || loadedStudent || '';
    const nextForm = {
      ...createDefaultFormData(),
      classId: config?.classId || loadedStudent?.currentClass?._id || '',
      studentId: String(studentId),
      subjectId: config?.subjectId || '',
      reportType: config?.reportType || loaded.reportType || 'monthly',
      dateRange: {
        startDate: dateInputValue(loaded?.dateRange?.startDate),
        endDate: dateInputValue(loaded?.dateRange?.endDate)
      },
      primaryLanguage: loaded?.requestedLanguages?.[0] || loaded?.language || 'en',
      secondaryLanguage: loaded?.requestedLanguages?.[1] || '',
      profileId: config?.profileId || loaded?.profileId || '',
      sources: Array.isArray(config?.sources) ? config.sources : createDefaultFormData().sources,
      sections: Array.isArray(config?.sections) && config.sections.length
        ? config.sections.map((section) => ({
          key: section.key,
          enabled: section.enabled !== false,
          maxWords: section.maxWords
        }))
        : createDefaultFormData().sections,
      recipients: { ...createDefaultFormData().recipients, ...(loaded?.recipients || {}) },
      teacherRemark: loaded?.teacherRemark || ''
    };

    const nextKey = buildGenerationKey(nextForm);
    // This form belongs to the draft being opened, so it is not a change to ask about.
    lastGenerationKey.current = nextKey;
    rememberStudent(loadedStudent);
    draftFormRef.current = { formData: nextForm, key: nextKey };
    setFormData(nextForm);
    setPrefilledProfile(null);
    setReport({ report: loaded?.content || '', evidence: loaded?.evidenceSnapshot || null });
    setDraft(loaded);
    setDraftStatus(loaded?.status || null);
    setDraftSettings(config ? 'recorded' : 'missing');
    setSendError(loaded?.sendError || null);
    setDeliveryInfo(null);
    setError(null);
    revisionRef.current = loaded?.revision || 0;
    arriveAt(3);
    loadEmailPreview(loaded?._id);
  }, [arriveAt, loadEmailPreview, rememberStudent]);

  const openDraft = useCallback(async (draftId) => {
    setDraftsError(null);
    try {
      const response = await api.get(`/reports/drafts/${draftId}`);
      if (!response.data?.success) {
        throw new Error(response.data?.message || t('loadDraftFailed'));
      }
      let loaded = response.data.data;
      // Drafts recorded before the profile snapshot carry only the student id;
      // its current class is needed to pre-select the class picker.
      if (!loaded?.config?.classId && loaded?.student) {
        const resolved = await fetchStudentById(loaded.student._id || loaded.student);
        if (resolved) {
          loaded = {
            ...loaded,
            student: {
              ...resolved,
              ...(typeof loaded.student === 'object' ? loaded.student : {})
            }
          };
        }
      }
      applyDraftToWorkspace(loaded);
      setShowDrafts(false);
      writeDraftParam(draftId);
      toast.success(t('draftOpened'));
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t('loadDraftFailed'));
      return false;
    } finally {
      setOpeningDraft(false);
    }
  }, [applyDraftToWorkspace, fetchStudentById, t, writeDraftParam]);

  const loadDrafts = useCallback(async (filters = draftFilters) => {
    setDraftsLoading(true);
    setDraftsError(null);
    try {
      const params = { fields: 'list' };
      if (filters.status) params.status = filters.status;
      if (filters.studentId) params.studentId = filters.studentId;
      const response = await api.get('/reports/drafts', { params });
      if (response.data?.success) {
        setDraftsList(response.data.data?.drafts || []);
      } else {
        setDraftsList([]);
        setDraftsError(response.data?.message || t('draftsLoadFailed'));
      }
    } catch (err) {
      // A refused request is not an empty list.
      setDraftsList([]);
      setDraftsError(err.response?.data?.message || err.message || t('draftsLoadFailed'));
    } finally {
      setDraftsLoading(false);
    }
  }, [draftFilters, t]);

  const handleToggleDrafts = useCallback(() => {
    // Not inside the state updater: React may run an updater twice.
    if (!showDrafts) loadDrafts();
    setShowDrafts(!showDrafts);
  }, [loadDrafts, showDrafts]);

  const handleDraftFiltersChange = useCallback((nextFilters) => {
    setDraftFilters(nextFilters);
    loadDrafts(nextFilters);
  }, [loadDrafts]);

  const requestCancelDraft = useCallback((target) => setCancelTarget(target), []);
  const dismissCancelDraft = useCallback(() => setCancelTarget(null), []);

  const confirmCancelDraft = useCallback(async () => {
    const target = cancelTarget;
    if (!target) return;
    setCancelling(true);
    try {
      const response = await api.delete(`/reports/drafts/${target.id}`);
      if (response.data?.success) {
        toast.success(t('draftCancelled'));
        setCancelTarget(null);
        setDraftsList((rows) => rows.filter((row) => String(row._id) !== String(target.id)));
        if (String(draft?._id || '') === String(target.id)) {
          resetGeneratedReport();
        }
        if (showDrafts) loadDrafts();
      } else {
        toast.error(response.data?.message || t('cancelFailed'));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('cancelFailed'));
    } finally {
      setCancelling(false);
    }
  }, [cancelTarget, draft, loadDrafts, resetGeneratedReport, showDrafts, t]);

  // Reload restores the draft in the URL; the Gradebook's handoff pre-fills the
  // student and month it was looking at.
  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;
    const draftId = searchParams.get('draft');
    if (draftId) {
      openDraft(draftId);
      return;
    }
    const studentId = searchParams.get('student');
    if (!studentId) return;
    const month = Number(searchParams.get('month'));
    const range = monthRange(month, searchParams.get('academicYear'));
    setFormData((prev) => ({
      ...prev,
      studentId,
      reportType: 'monthly',
      dateRange: range || prev.dateRange
    }));
    // The picker shows a name, not an id, when the gradebook hands off.
    fetchStudentById(studentId);
    // Run once on mount; the query string is the entry point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Generate and the R18 pre-check must send the same configuration, so both
  // read the payload from here.
  const buildGenerationPayload = useCallback(() => {
    const requestedLanguages = buildRequestedLanguages(
      formData.primaryLanguage,
      formData.secondaryLanguage
    );
    return {
      ...formData,
      language: toLegacyLanguageValue(requestedLanguages),
      requestedLanguages
    };
  }, [formData]);

  const runEvidencePreview = useCallback(async () => {
    if (!formData.studentId) {
      toast.error(t('checkRequiresStudent'));
      return null;
    }
    if (!formData.sources.length) {
      toast.error(t('checkRequiresSources'));
      return null;
    }
    setPreviewing(true);
    setPreviewError(null);
    try {
      const response = await api.post('/reports/evidence-preview', buildGenerationPayload(), {
        timeout: 60000,
        skipErrorToast: true
      });
      if (response.data?.success) {
        setEvidencePreview(response.data.data);
        return response.data.data;
      }
      const message = response.data?.message || t('requestFailed');
      setPreviewError(message);
      return null;
    } catch (err) {
      const message = err.response?.data?.message || t('serverUnreachable');
      setPreviewError(message);
      return null;
    } finally {
      setPreviewing(false);
    }
  }, [buildGenerationPayload, formData.sources.length, formData.studentId, t]);

  const handlePrintDraft = useCallback(async () => {
    if (!draft?._id) return;
    try {
      // R17: the server prints the frozen approved copy, not the current form.
      await printEndpoint(`/reports/drafts/${draft._id}/print`);
    } catch (err) {
      toast.error(printableErrorText(err, t('printFailed')));
    }
  }, [draft, t]);

  const handleGenerateDraft = useCallback(async ({ regenerateFrom } = {}) => {
    if (busyRef.current) return;
    if (!formData.sources.length) {
      const message = t('sourcesRequired');
      setError(message);
      toast.error(message);
      return;
    }
    if (!begin()) return;
    setError(null);
    setReport(null);
    setDraft(null);
    setDraftStatus(null);
    setEmailPreview(null);
    setSendError(null);
    setDeliveryInfo(null);
    setDraftSettings('recorded');
    revisionRef.current = 0;

    const payload = {
      ...buildGenerationPayload(),
      ...(regenerateFrom ? { regenerateFrom } : {})
    };
    // R14: the same key on a retry makes the server answer with the draft it
    // already generated instead of charging for a second one.
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = newIdempotencyKey();
    const requestOptions = {
      ...GENERATE_REQUEST_OPTIONS,
      headers: { 'Idempotency-Key': idempotencyKeyRef.current }
    };

    const applyResult = (data) => {
      setReport(data);
      setDraft(data.draft);
      setDraftStatus(data.draft?.status || DRAFT_STATUSES.DRAFT);
      setDataExpanded(true);
      idempotencyKeyRef.current = null;
      draftFormRef.current = { formData, key: generationKey };
      toast.success(t('draftGenerated'));
      writeDraftParam(data.draft?._id);
      arriveAt(3);
      loadEmailPreview(data.draft?._id);
    };

    try {
      let response;
      try {
        response = await api.post('/reports/generate-advanced', payload, requestOptions);
      } catch (err) {
        // Missing evidence is a decision for the teacher, not a silent gap.
        if (err.response?.status === 409 && err.response?.data?.code === 'EVIDENCE_PARTIAL') {
          const proceed = window.confirm(
            `${err.response.data.message}\n\n${t('generateWithoutMissing')}`
          );
          if (!proceed) {
            setError(err.response.data.message);
            return;
          }
          response = await api.post('/reports/generate-advanced', {
            ...payload,
            acknowledgeFailedSources: true
          }, requestOptions);
        } else {
          throw err;
        }
      }

      if (response.data.success) {
        applyResult(response.data.data);
      } else {
        setError(response.data.message || t('generateFailed'));
        toast.error(response.data.message || t('generateFailed'));
      }
    } catch (err) {
      // A timeout is not "could not connect": the server may still be writing
      // the draft, so a retry could create a second one and spend credits twice.
      const message = err.code === 'ECONNABORTED'
        ? t('generateTimeout')
        : err.response?.data?.message || t('serverUnreachable');
      setError(message);
      toast.error(message);
    } finally {
      finish();
    }
  }, [arriveAt, begin, buildGenerationPayload, finish, formData, generationKey, loadEmailPreview, t, writeDraftParam]);

  const handleApproveDraft = useCallback(async () => {
    if (!draft?._id || !begin()) return;

    try {
      // Approval is the moment the draft freezes, so the recipient checkboxes
      // travel with it.
      const response = await api.post(`/reports/drafts/${draft._id}/approve`, {
        recipients: formData.recipients
      });
      if (response.data.success) {
        setDraft(response.data.data);
        revisionRef.current = response.data.data?.revision || 0;
        setDraftStatus(DRAFT_STATUSES.APPROVED);
        setSendError(null);
        toast.success(t('approveSuccess'));
        loadEmailPreview(draft._id);
      } else {
        toast.error(response.data.message || t('approveFailed'));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('serverUnreachable'));
    } finally {
      finish();
    }
  }, [begin, draft, finish, formData.recipients, loadEmailPreview, t]);

  const handleSendDraft = useCallback(async () => {
    if (!draft?._id || !begin()) return;
    setSendError(null);
    setDeliveryInfo(null);

    // The server tells us which of three very different outcomes happened:
    // everyone got it, some addresses failed, or acceptance is unconfirmed.
    // Only the first two are ours to retry.
    const applySendResult = (data) => {
      setDraftStatus(data?.draft?.status || DRAFT_STATUSES.FAILED);
      if (data?.emailResults) setDeliveryInfo(data.emailResults);
    };

    const offline = t('sendOffline');

    try {
      const response = await api.post(`/reports/drafts/${draft._id}/send`);
      if (response.data.success) {
        setDraftStatus(DRAFT_STATUSES.SENT);
        toast.success(t('sendSuccess'));
      } else {
        const message = response.data.message || t('sendFailed');
        applySendResult(response.data.data);
        setSendError(message);
        toast.error(message);
      }
    } catch (err) {
      // A rejected send still carries the server's reason; saying "could not
      // connect" would hide whether the family got the email or not.
      const message = err.response?.data?.message || offline;
      if (err.response?.status === 409) {
        // Someone else already claimed this send.
        setDraftStatus(DRAFT_STATUSES.SENDING);
      } else if (err.response) {
        applySendResult(err.response.data?.data);
      }
      // With no response there is no delivery answer at all, so the status
      // stays where it was instead of guessing sent or failed.
      setSendError(message);
      toast.error(message);
    } finally {
      finish();
    }
  }, [begin, draft, finish, t]);

  // Reload the server's copy of the draft: used after a conflict, a retry, or
  // any action whose response we cannot trust to be the latest state.
  const refreshDraft = useCallback(async (draftId) => {
    const id = draftId || draft?._id;
    if (!id) return null;
    try {
      const response = await api.get(`/reports/drafts/${id}`);
      if (!response.data?.success) return null;
      const fresh = response.data.data;
      setDraft(fresh);
      setDraftStatus(fresh?.status || null);
      revisionRef.current = fresh?.revision || 0;
      setReport((prev) => (prev ? { ...prev, report: fresh?.content ?? prev.report } : prev));
      setSendError(fresh?.sendError || null);
      return fresh;
    } catch {
      return null;
    }
  }, [draft]);

  // Returns true only when the server accepted the edit, so the preview pane
  // can decide whether to leave edit mode.
  const handleUpdateDraftContent = useCallback(async (content) => {
    if (!draft?._id) return false;

    try {
      const response = await api.patch(`/reports/drafts/${draft._id}`, {
        content,
        revision: revisionRef.current
      });
      if (response.data.success) {
        revisionRef.current = response.data.data?.revision ?? revisionRef.current;
        setReport((prev) => ({ ...prev, report: content }));
        toast.success(t('updateSuccess'));
        loadEmailPreview(draft._id);
        return true;
      }
      toast.error(response.data.message || t('updateFailed'));
      return false;
    } catch (err) {
      // Someone else changed this draft: our copy is stale, so pull theirs
      // rather than letting the teacher keep typing into the old version.
      if (err.response?.data?.code === 'REVISION_CONFLICT') {
        toast.error(err.response.data.message || t('conflictReload'));
        await refreshDraft(draft._id);
        loadEmailPreview(draft._id);
        return false;
      }
      toast.error(err.response?.data?.message || t('serverUnreachable'));
      return false;
    }
  }, [draft, loadEmailPreview, refreshDraft, t]);

  // The remark belongs to the draft once it exists: sync on blur rather than
  // requesting on every keystroke, and only while the draft is still editable.
  const handleTeacherRemarkBlur = useCallback(async (teacherRemark) => {
    setFormData((prev) => (prev.teacherRemark === teacherRemark ? prev : { ...prev, teacherRemark }));
    if (!draft?._id || draftStatus !== DRAFT_STATUSES.DRAFT) return;
    try {
      const response = await api.patch(`/reports/drafts/${draft._id}`, {
        teacherRemark,
        revision: revisionRef.current
      });
      if (response.data.success) {
        revisionRef.current = response.data.data?.revision ?? revisionRef.current;
        loadEmailPreview(draft._id);
      }
    } catch (err) {
      if (err.response?.data?.code === 'REVISION_CONFLICT') {
        await refreshDraft(draft._id);
        toast.error(err.response.data.message || t('conflictReload'));
        return;
      }
      toast.error(err.response?.data?.message || t('remarkSaveFailed'));
    }
  }, [draft, draftStatus, loadEmailPreview, refreshDraft, t]);

  // The recipients of an open draft can change on step 2. Saving them on the way
  // back to review keeps the "To" line of the preview true before approval.
  const saveDraftRecipients = useCallback(async () => {
    if (!draft?._id || draftStatus !== DRAFT_STATUSES.DRAFT) return;
    if (sameRecipients(draft.recipients, formData.recipients)) return;
    if (!begin()) return;
    try {
      const response = await api.patch(`/reports/drafts/${draft._id}`, {
        recipients: formData.recipients,
        revision: revisionRef.current
      });
      if (response.data.success) {
        revisionRef.current = response.data.data?.revision ?? revisionRef.current;
        setDraft((prev) => (prev ? { ...prev, recipients: formData.recipients } : prev));
        loadEmailPreview(draft._id);
      } else {
        toast.error(response.data.message || t('updateFailed'));
      }
    } catch (err) {
      if (err.response?.data?.code === 'REVISION_CONFLICT') await refreshDraft(draft._id);
      toast.error(err.response?.data?.message || t('updateFailed'));
    } finally {
      finish();
    }
  }, [begin, draft, draftStatus, finish, formData.recipients, loadEmailPreview, refreshDraft, t]);

  const goToStep = useCallback((target) => {
    arriveAt(target);
    if (target === 3) saveDraftRecipients();
  }, [arriveAt, saveDraftRecipients]);

  const startNewReport = useCallback(() => {
    resetGeneratedReport();
    arriveAt(1);
  }, [arriveAt, resetGeneratedReport]);

  // Reopen puts the draft back into editing so a typo found after approval can
  // be fixed without regenerating (regenerating would spend AI credits again).
  const handleReopenDraft = useCallback(async () => {
    if (!draft?._id || !begin()) return;
    try {
      const response = await api.post(`/reports/drafts/${draft._id}/reopen`);
      if (response.data.success) {
        setDraft(response.data.data);
        setDraftStatus(DRAFT_STATUSES.DRAFT);
        revisionRef.current = response.data.data?.revision || 0;
        setSendError(null);
        setDeliveryInfo(null);
        toast.success(t('reopenSuccess'));
        loadEmailPreview(draft._id);
      } else {
        toast.error(response.data.message || t('reopenFailed'));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('serverUnreachable'));
    } finally {
      finish();
    }
  }, [begin, draft, finish, loadEmailPreview, t]);

  // 'unknown' means the provider may already have delivered: the teacher reads
  // the recorded status instead of us guessing (and possibly double-sending).
  const handleCheckDelivery = useCallback(async (draftId) => {
    const id = draftId || draft?._id;
    if (!id) return;
    try {
      const response = await api.get(`/reports/email-status/${id}`);
      const status = response.data?.data;
      if (response.data?.success) {
        setDeliveryInfo(status);
        toast(t('deliverySummary', {
          delivered: status.sent,
          unknown: status.unknown,
          failed: status.failed,
          pending: status.pending
        }));
      } else {
        toast.error(response.data.message || t('deliveryLoadFailed'));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('deliveryLoadFailed'));
    }
  }, [draft, t]);

  // Only definitely-failed addresses are resent; the server never re-sends an
  // address whose acceptance is unconfirmed.
  const handleRetryFailedEmails = useCallback(async () => {
    if (!draft?._id || !begin()) return;
    try {
      const response = await api.post(`/reports/retry-emails/${draft._id}`);
      const r = response.data?.data || {};
      if (response.data?.success) {
        if (!r.retried) {
          toast(t('retryNone'));
        } else {
          toast.success(t('retrySummary', {
            retried: r.retried,
            delivered: r.successful,
            failed: r.failed || 0,
            unknown: r.unknown || 0
          }));
        }
        await refreshDraft(draft._id);
        handleCheckDelivery(draft._id);
      } else {
        toast.error(response.data.message || t('retryFailedToast'));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('retryFailedToast'));
    } finally {
      finish();
    }
  }, [begin, draft, finish, refreshDraft, handleCheckDelivery, t]);

  // R11: the previous draft stays in history as cancelled, pointing at this one.
  const handleRegenerate = useCallback(async () => {
    setRegenerateOpen(false);
    await handleGenerateDraft({ regenerateFrom: draft?._id });
  }, [draft, handleGenerateDraft]);

  const retryEmailPreview = useCallback(() => {
    loadEmailPreview(draft?._id);
  }, [loadEmailPreview, draft]);

  return {
    step,
    arrival,
    goToStep,
    startNewReport,
    openingDraft,
    selectedStudent: studentRecord,
    studentRecordFailed: Boolean(formData.studentId) && recordFailedFor === formData.studentId,
    handlePickStudent,
    handleClearStudent,
    classes,
    subjects,
    formData,
    generating,
    report,
    error,
    draft,
    draftStatus,
    dataExpanded,
    setDataExpanded,
    profiles,
    profilesError,
    prefilledProfile,
    setProfiles,
    regenerateOpen,
    setRegenerateOpen,
    settingsOpen,
    setSettingsOpen,
    handleInputChange,
    handleProfileSelect,
    handleGenerateDraft,
    handleApproveDraft,
    handleSendDraft,
    handleUpdateDraftContent,
    handleTeacherRemarkBlur,
    handleReopenDraft,
    handleRetryFailedEmails,
    handleCheckDelivery,
    handleRegenerate,
    emailPreview,
    emailPreviewLoading,
    retryEmailPreview,
    sendError,
    deliveryInfo,
    evidencePreview,
    previewing,
    previewError,
    runEvidencePreview,
    handlePrintDraft,
    draftSettings,
    showDrafts,
    handleToggleDrafts,
    draftsList,
    draftsLoading,
    draftsError,
    draftFilters,
    handleDraftFiltersChange,
    loadDrafts,
    openDraft,
    cancelTarget,
    cancelling,
    requestCancelDraft,
    dismissCancelDraft,
    confirmCancelDraft
  };
};

export default useAdvancedReportGenerator;
