import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import PageSkeleton from '../../components/skeleton/PageSkeleton';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { fetchBehaviorSettings } from '../../api/behaviorApi';
import { selectUser } from '../../store/slices/authSlice';
import { selectCurrentAcademicYear } from '../../store/slices/uiSlice';
import { useGrowth, useGrowthText } from './growthHooks';
import { Loaded, Picker } from './parts';
import { CLASS_TOOLS, GROWTH_PATH, classText, openTab, sortTraits, tabsFor } from './utils/growthRules';
import './studentGrowth.css';

const WriteTab = lazy(() => import('./WriteTab'));
const FollowUpTab = lazy(() => import('./FollowUpTab'));
const StudentsTab = lazy(() => import('./StudentsTab'));
const StudentView = lazy(() => import('./StudentView'));
const SuggestedGoals = lazy(() => import('./SuggestedGoals'));
const ClassTools = lazy(() => import('./ClassTools'));
const AwardsTab = lazy(() => import('./AwardsTab'));
const SettingsTab = lazy(() => import('./SettingsTab'));
const BehaviorLogWorkspace = lazy(() => import('../behavior/BehaviorManagementPage/BehaviorLogWorkspace'));
const PlpSupervisorDashboard = lazy(() => import('../plp/PlpSupervisorDashboard'));

const CLASS_KEY = 'studentGrowth.class';
const VIEWS = ['everything', 'goals', 'record', 'support'];
const rememberedClass = () => { try { return sessionStorage.getItem(CLASS_KEY) || ''; } catch { return ''; } };
const rememberClass = (id) => { try { sessionStorage.setItem(CLASS_KEY, id); } catch { /* the choice is only a convenience */ } };

/** Every behavior record, with its filters, reviews and formal cases. */
const BehaviorRecords = ({ user, cases }) => {
    const load = useCallback(() => fetchBehaviorSettings().then((payload) => payload?.settings || {}), []);
    const page = useGrowth(load);
    return (
        <Loaded state={page}>
            {(settings) => <BehaviorLogWorkspace key={String(cases)} user={user} settings={settings} cases={cases} recordLink={`${GROWTH_PATH}?tab=write`} />}
        </Loaded>
    );
};

const Page = ({ scope, reloadScope, traitState }) => {
    const { t } = useGrowthText();
    const user = useSelector(selectUser);
    const [params, setParams] = useSearchParams();
    const [waiting, setWaiting] = useState(null);
    const [picked, setPicked] = useState(rememberedClass);

    const tab = openTab(scope, params.get('tab'));
    const view = params.get('view') || '';
    const studentId = params.get('student') || '';
    const { classes } = scope;
    const chosen = params.get('class') || picked;
    // Until they choose, a homeroom teacher starts on the homeroom class, and
    // the lists that can show every class do.
    const everyClass = !chosen || chosen === 'all';
    const classroom = classes.find((row) => row.id === chosen) || classes.find((row) => row.level === 'full') || classes[0];
    const allowsAll = ['follow-up', 'awards'].includes(tab);
    const classId = allowsAll && everyClass ? '' : classroom?.id || '';

    const allTraits = useMemo(() => sortTraits(traitState.data || []), [traitState.data]);
    const traits = useMemo(() => allTraits.filter((row) => row.isActive !== false), [allTraits]);

    const setClass = useCallback((id) => {
        rememberClass(id);
        setPicked(id);
        setParams((now) => {
            if (!now.has('class')) return now;
            const next = new URLSearchParams(now);
            next.delete('class');
            return next;
        }, { replace: true });
    }, [setParams]);

    // The count beside Follow up, on every tab.
    const loadCount = tab !== 'follow-up' && classes.length > 0 && waiting === null;
    useEffect(() => {
        if (!loadCount) return undefined;
        const abort = new AbortController();
        studentGrowthApi.followUp('', abort.signal).then((data) => setWaiting(data.problems.length)).catch(() => {});
        return () => abort.abort();
    }, [loadCount]);
    const onCount = useCallback((count) => { if (!classId) setWaiting(count); }, [classId]);

    const teacherPart = scope.teacher ? `&teacherId=${scope.teacher.id}` : '';
    const listLink = `${GROWTH_PATH}?tab=students${teacherPart}`;
    const studentLink = (id, extra = '', inClass = '') => `${GROWTH_PATH}?tab=students&student=${id}${inClass ? `&class=${inClass}` : ''}${extra}${teacherPart}`;
    const showsClass = classes.length > 0 && tab !== 'settings' && !studentId && !['teachers', 'records', 'cases'].includes(view);
    const picker = showsClass && (
        <Picker
            label={t('class')}
            value={allowsAll && everyClass ? 'all' : classroom.id}
            onChange={setClass}
            options={[...(allowsAll ? [['all', t('allClasses')]] : []), ...classes.map((row) => [row.id, classText(row)])]}
        />
    );

    const content = () => {
        if (tab === 'settings') {
            return <SettingsTab part={params.get('part')} places={scope.places} traits={allTraits} reloadScope={reloadScope} reloadTraits={traitState.reload} />;
        }
        if (view === 'teachers' && tab === 'students') return <PlpSupervisorDashboard />;
        if (['records', 'cases'].includes(view) && tab === 'follow-up') return <BehaviorRecords user={user} cases={view === 'cases'} />;
        if (!classes.length) return <div className="sg-card sg-message"><p>{t(scope.teacher ? 'teacherNoClasses' : 'noClasses')}</p></div>;
        if (tab === 'write') {
            const about = params.get('about') || '';
            return <WriteTab key={`${classroom.id}-${about}`} scope={scope} classroom={classroom} traits={traits} about={about} studentLink={studentLink} />;
        }
        if (tab === 'follow-up') return <FollowUpTab classId={classId} traits={traits} studentLink={studentLink} onCount={onCount} />;
        if (tab === 'awards') return <AwardsTab traits={traits} classId={classId} studentLink={studentLink} />;
        if (studentId) {
            return (
                <StudentView
                    key={studentId}
                    scope={scope}
                    classes={classes}
                    studentId={studentId}
                    view={VIEWS.includes(view) ? view : 'everything'}
                    show={params.get('show') || ''}
                    goalId={params.get('goal') || ''}
                    taskId={params.get('task') || ''}
                    recordId={params.get('record') || ''}
                    opensEmail={params.get('open') === 'email'}
                    traits={traits}
                    studentLink={studentLink}
                    writeLink={`${GROWTH_PATH}?tab=write&about=${studentId}`}
                    backLink={listLink}
                    onClass={setClass}
                />
            );
        }
        const canSuggest = scope.canWritePlp && classroom.subjects.length > 0;
        if (view === 'suggested' && canSuggest) return <SuggestedGoals key={classroom.id} classroom={classroom} backLink={`${GROWTH_PATH}?tab=students`} />;
        if (CLASS_TOOLS.includes(view) && classroom.level === 'full') {
            return (
                <ClassTools tool={view} scope={scope} classroom={classroom} traits={traits} picker={picker} backLink={listLink}
                    recordLink={(id, record) => studentLink(id, `&view=record&record=${record}`, classroom.id)} />
            );
        }
        return <StudentsTab picker={links.length ? null : picker} classroom={classroom} canSuggest={canSuggest} studentLink={studentLink} toolLink={(key) => `${listLink}&view=${key}`} />;
    };

    const links = tab === 'follow-up' && scope.behaviorEnabled
        ? [['', 'follow.today'], ['records', 'follow.records'], ['cases', 'follow.cases']]
        : tab === 'students' && !studentId && user?.role !== 'teacher' ? [['', 'studentsList'], ['teachers', 'teachersList']] : [];
    // The class list has its own row of tools, so the class goes there.
    const inList = tab === 'students' && !studentId && (CLASS_TOOLS.includes(view) || (!view && !links.length));
    const intro = { write: 'intro.write', 'follow-up': 'intro.follow', awards: 'intro.awards' }[tab];

    return (
        <>
            <header className="sg-head">
                <h1>{t('title')}</h1>
                <nav className="sg-tabs" aria-label={t('title')}>
                    {tabsFor(scope).map((key) => (
                        <Link key={key} to={`${GROWTH_PATH}?tab=${key}`} aria-current={tab === key ? 'page' : undefined}>
                            {t(`tabs.${key}`)}
                            {key === 'follow-up' && waiting > 0 && <span className="sg-badge">{waiting}<span className="sg-hidden"> {t('toDo')}</span></span>}
                        </Link>
                    ))}
                </nav>
            </header>
            {(intro || picker || links.length > 0) && !studentId && !inList && (
                <div className="sg-between">
                    {links.length > 0 ? (
                        <nav className="sg-row is-tight" aria-label={t(`tabs.${tab}`)}>
                            {links.map(([key, label]) => (
                                <Link key={key} className="sg-chip is-round" aria-current={(view || '') === key ? 'page' : undefined} to={`${GROWTH_PATH}?tab=${tab}${key ? `&view=${key}` : ''}`}>{t(label)}</Link>
                            ))}
                        </nav>
                    ) : <p className="sg-muted">{intro ? t(intro) : ''}</p>}
                    {picker}
                </div>
            )}
            {scope.teacher?.name && (
                <div className="sg-row sg-notice">
                    <p>{t('teacherOnly', { name: scope.teacher.name })}</p>
                    <Link className="sg-link" to={`${GROWTH_PATH}?tab=students&view=teachers`}>{t('teacherAll')}</Link>
                </div>
            )}
            <Suspense key={`${tab}-${view}`} fallback={<PageSkeleton />}>{content()}</Suspense>
        </>
    );
};

export default function StudentGrowthPage() {
    const { i18n } = useGrowthText();
    const academicYear = useSelector(selectCurrentAcademicYear);
    const teacherId = useSearchParams()[0].get('teacherId') || '';
    const loadScope = useCallback((signal) => studentGrowthApi.scope({
        ...(academicYear ? { academicYear } : {}), ...(teacherId ? { teacherId } : {})
    }, signal), [academicYear, teacherId]);
    const loadTraits = useCallback((signal) => studentGrowthApi.traits(signal), []);
    const scope = useGrowth(loadScope);
    const traitState = useGrowth(loadTraits);
    return (
        <div className="sg-page" dir={i18n.dir()}>
            <Loaded state={scope}>{(data) => <Page scope={data} reloadScope={scope.reload} traitState={traitState} />}</Loaded>
        </div>
    );
}
