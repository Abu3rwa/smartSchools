import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  fetchAvailableYears,
  selectAvailableYears,
  selectAvailableYearsLoading,
  selectCurrentAcademicYear,
} from '../../../../store/slices/uiSlice';
import useStudentWork from '../../../../hooks/useStudentWork';
import { categoriesOf, filterWork, groupWork, sortWork, subjectsOf } from '../../../../utils/studentWork';
import AssignmentsToolbar from './components/AssignmentsToolbar';
import ReviewQueue from './components/ReviewQueue';
import WorkGroup from './components/WorkGroup';
import { categoryLabel } from '../../../../utils/workCategoryLabel';
import '../../../../components/student/studentPortal.css';
import './StudentMyAssignmentsPage.css';

const SCROLL_KEY = 'student-my-assignments-scroll';
const VIEWS = ['subject', 'type', 'skill', 'todo'];

const storage = {
  read: (key) => {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null; // storage can be unavailable in private browsing
    }
  },
  write: (key, value) => {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // storage can be unavailable in private browsing
    }
  },
};

const StudentMyAssignmentsPage = () => {
  const { t, i18n } = useTranslation('assignments');
  const dispatch = useDispatch();
  const currentYear = useSelector(selectCurrentAcademicYear);
  const availableYears = useSelector(selectAvailableYears) || [];
  const yearsLoading = useSelector(selectAvailableYearsLoading);
  const restored = useRef(false);

  const [params, setParams] = useSearchParams();
  const read = (key) => params.get(key) || '';
  const filters = {
    q: read('q'),
    category: read('category'),
    state: read('state'),
    subject: read('subject'),
    semester: read('semester'),
  };
  const sort = read('sort') || 'assignedDate';
  const view = VIEWS.includes(read('view')) ? read('view') : 'subject';
  const year = read('year') || currentYear || '';
  const [search, setSearch] = useState(filters.q);

  const { items, categories, sourceErrors, hasList, loading, error, reload } = useStudentWork(year);

  const update = useCallback((patch) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('page');
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => {
    dispatch(fetchAvailableYears());
  }, [dispatch]);

  useEffect(() => {
    if (search === filters.q) return undefined;
    const timer = setTimeout(() => update({ q: search }), 250);
    return () => clearTimeout(timer);
  }, [search, filters.q, update]);

  useEffect(() => {
    const save = () => storage.write(SCROLL_KEY, String(window.scrollY));
    window.addEventListener('scroll', save, { passive: true });
    return () => {
      save();
      window.removeEventListener('scroll', save);
    };
  }, []);

  useEffect(() => {
    if (restored.current || items.length === 0) return;
    restored.current = true;
    const saved = Number(storage.read(SCROLL_KEY));
    if (saved) window.requestAnimationFrame(() => window.scrollTo({ top: saved }));
  }, [items.length]);

  const { q, category, state, subject, semester } = filters;
  const chips = useMemo(() => categoriesOf(items, categories), [items, categories]);
  const subjects = useMemo(() => subjectsOf(items), [items]);
  const groups = useMemo(
    () => groupWork(sortWork(filterWork(items, { q, category, state, subject, semester }), sort), view),
    [items, q, category, state, subject, semester, sort, view],
  );

  const labels = useMemo(
    () => new Map(chips.map((chip) => [chip.key, { ...chip, label: categoryLabel(chip, t, i18n.language) }])),
    [chips, t, i18n.language],
  );
  const groupName = (key) => ({
    subject: key || t('work.noSubject'),
    type: labels.get(key)?.label || key,
    skill: key || t('work.noSkill'),
    todo: t(`work.groups.${key}`),
  })[view];

  const renderBody = () => {
    if (!hasList && error) {
      return (
        <div className="sp-note" role="alert">
          <p>{t('student.error.title')}</p>
          <button type="button" className="sp-button" onClick={reload}>{t('student.error.retry')}</button>
        </div>
      );
    }
    if (!hasList) {
      return <div className="sp-loading" role="status" aria-label={t('work.loading')}><span /><span /><span /><span /></div>;
    }
    if (items.length === 0) return <p className="sp-note">{t('student.empty.title')}. {t('student.empty.body')}</p>;
    if (groups.length === 0) return <p className="sp-note">{t('work.noMatch')}</p>;
    return groups.map((group) => (
      <WorkGroup key={group.key || 'none'} group={group} name={groupName(group.key)} view={view} categories={labels} />
    ));
  };

  return (
    <div className="sp-page sp-headings my-work">
      <header className="sp-hero my-work-hero">
        <div className="sp-hero-body sp-hero-title">
          <h1>{t('work.title')}</h1>
          <p>{t('work.subtitle')}</p>
        </div>
      </header>

      <div className="my-work-body">
        <AssignmentsToolbar
          search={search}
          onSearch={setSearch}
          filters={filters}
          sort={sort}
          view={view}
          views={VIEWS}
          chips={[...labels.values()]}
          total={items.length}
          subjects={subjects}
          years={availableYears}
          year={year}
          yearsLoading={yearsLoading}
          onChange={update}
        />

        {sourceErrors.length > 0 || (hasList && error) ? (
          <div className="my-work-warning" role="status">
            <span>{t('student.sourceErrors.partial')}</span>
            <button type="button" onClick={reload}>{t('student.error.retry')}</button>
          </div>
        ) : null}

        {hasList ? <ReviewQueue /> : null}
        <div aria-busy={loading}>{renderBody()}</div>

        <footer className="my-work-footer">
          <Link to="/portal/my-results">{t('work.testResults')}</Link>
          <button type="button" onClick={reload} disabled={loading}>
            {loading ? t('work.refreshing') : t('work.refresh')}
          </button>
        </footer>
      </div>
    </div>
  );
};

export default StudentMyAssignmentsPage;
