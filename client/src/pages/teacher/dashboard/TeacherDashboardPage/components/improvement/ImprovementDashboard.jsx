import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { selectUser } from '../../../../../../store/slices/authSlice';
import { fetchSubPendingCountThunk, selectPendingCount } from '../../../../../../store/slices/substitutionsSlice';
import { selectCurrentAcademicYear } from '../../../../../../store/slices/uiSlice';
import useRespond from '../../../../../../components/curriculumLoop/respond/useRespond';
import useAddStudents from '../../hooks/useAddStudents';
import useInboxAttention from '../../hooks/useInboxAttention';
import useLessonPlanShortcut from '../../hooks/useLessonPlanShortcut';
import useNowMinutes from '../../hooks/useNowMinutes';
import useStudentMessages from '../../hooks/useStudentMessages';
import useTeacherSummary from '../../hooks/useTeacherSummary';
import useTimetable from '../../hooks/useTimetable';
import {
    academicExcellenceLink,
    filterByClass,
    listClassFilters,
    prepareNextClass,
    quizTarget,
    rowsOfClass,
    respondTarget,
    selectCheckIns,
    selectDoNext,
    selectRounds,
    studentTarget,
    summarizeSupport
} from '../../utils/improvementModel';
import { getNextClass, getTodayLabel } from '../../utils/teacherDashboardPresentation';
import TodayScheduleCard from '../TodayScheduleCard';
import CheckInCard from './CheckInCard';
import ClassLevelsCard from './ClassLevelsCard';
import DayLine from './DayLine';
import DoNextCard from './DoNextCard';
import FirstQuizCard from './FirstQuizCard';
import ImprovementHeader from './ImprovementHeader';
import NextClassCard from './NextClassCard';
import QuickLinks from './QuickLinks';
import { CardSkeleton, LoadError } from './StatusBlocks';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/inter';
import './ImprovementDashboard.css';

const LiveGroupDialog = lazy(() => import('./LiveGroupDialog'));
const RoundsDialog = lazy(() => import('./RoundsDialog'));
const TeacherGuide = lazy(() => import('./guide/TeacherGuide'));

const TARGETS = { practice: respondTarget, teach: respondTarget, student: studentTarget, quiz: quizTarget };

const NO_CLASSES = [];

const toGroupTarget = ({ entry, group }, academicYear) => ({
    classId: entry.classId,
    subjectId: entry.subjectId,
    unitKey: entry.unitKey,
    academicYear,
    standardId: group.standard.id,
    standardCode: group.standard.code,
    standardName: group.standard.name,
    studentIds: group.studentIds
});

const FailedClassesNote = ({ classes, onRetry, t }) => (
    <p className="ti-failed" role="alert">
        {t('status.someFailed', { classes: classes.map((entry) => `${entry.className} · ${entry.subjectName}`).join(', ') })}
        <button type="button" className="ti-btn outline small" onClick={onRetry}>{t('status.retry')}</button>
    </p>
);

const ImprovementDashboard = () => {
    const { t, i18n } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement' });
    const { t: tFallback } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.fallbacks' });
    const dispatch = useDispatch();
    const user = useSelector(selectUser);
    const pendingCount = useSelector(selectPendingCount);
    const academicYear = useSelector(selectCurrentAcademicYear);
    const inboxCount = useInboxAttention();
    const nowMinutes = useNowMinutes();
    const timetable = useTimetable();
    const summary = useTeacherSummary(academicYear);
    const { send, sendingKey } = useStudentMessages({ onSent: summary.reload });
    const { openLessonPlan, opening } = useLessonPlanShortcut();
    const [classId, setClassId] = useState('');
    const [groupTarget, setGroupTarget] = useState(null);
    const [showsRounds, setShowsRounds] = useState(false);
    const [showsGuide, setShowsGuide] = useState(false);
    const navigate = useNavigate();
    const { openRespond, respondUi } = useRespond({ onChanged: summary.reload });
    const { addStudents, addingId } = useAddStudents({ onAdded: summary.reload });

    useEffect(() => {
        dispatch(fetchSubPendingCountThunk());
    }, [dispatch]);

    const locale = i18n.resolvedLanguage || i18n.language;
    const allClasses = summary.classes || NO_CLASSES;
    const classOptions = useMemo(() => listClassFilters(allClasses), [allClasses]);
    // Without results there is no filter on screen, so the day line shows every class.
    const chosenClass = classOptions.find((option) => option.id === classId);
    const next = getNextClass(rowsOfClass(timetable.todaySchedule, chosenClass?.id), nowMinutes);
    const nextRow = next?.row;

    const preparation = useMemo(() => prepareNextClass(allClasses, nextRow), [allClasses, nextRow]);
    const view = useMemo(() => {
        const classes = filterByClass(allClasses, classId);
        return {
            classes,
            // With one class on screen its name would only repeat the filter.
            showsClass: listClassFilters(classes).length > 1,
            failed: classes.filter((entry) => entry.status === 'failed'),
            hasScores: classes.some((entry) => entry.status === 'ready'),
            doNext: selectDoNext(classes),
            checkIns: selectCheckIns(classes),
            support: summarizeSupport(classes),
            rounds: selectRounds(classes)
        };
    }, [allClasses, classId]);

    const respond = (kind, item) => openRespond(kind, TARGETS[kind](item, academicYear), {
        onSeeDetails: () => navigate(academicExcellenceLink(item))
    });

    const allFailed = view.classes.length > 0 && view.failed.length === view.classes.length;
    const canShowResults = !summary.loading && !summary.error && !allFailed;

    return (
        <div className="tdash ti">
            <ImprovementHeader
                firstName={user?.firstName || tFallback('teacherName')}
                dateLabel={getTodayLabel(locale)}
                doNextCount={view.doNext.length}
                inboxCount={inboxCount}
                subRequestsCount={pendingCount?.count ?? 0}
                classOptions={classOptions}
                classId={classId}
                onSelectClass={setClassId}
                onOpenGuide={() => setShowsGuide(true)}
            />

            <DayLine
                timetable={timetable}
                next={next}
                chosenClass={chosenClass}
                locale={locale}
            >
                {next && (
                    <NextClassCard
                        next={next}
                        locale={locale}
                        preparation={preparation}
                        preparing={summary.loading}
                        openingLesson={opening}
                        onOpenLesson={openLessonPlan}
                        onMakeGroup={(prepared) => setGroupTarget(toGroupTarget(prepared, academicYear))}
                        onRemind={(groups) => send({ key: 'next-class', kind: 'practice_reminder', groups })}
                        sendingKey={sendingKey}
                    />
                )}
                <TodayScheduleCard
                    todaySchedule={timetable.todaySchedule}
                    weekSchedule={timetable.weekSchedule}
                    timetableLoading={timetable.loading}
                    timetableError={timetable.error}
                    nowMinutes={nowMinutes}
                    onRetry={timetable.reload}
                />
            </DayLine>

            {summary.loading && (
                <>
                    <CardSkeleton rows={1} />
                    <div className="ti-columns">
                        <CardSkeleton rows={4} />
                        <CardSkeleton rows={3} />
                    </div>
                </>
            )}
            {(summary.error || allFailed) && (
                <LoadError message={t('status.failed')} retryLabel={t('status.retry')} onRetry={summary.reload} />
            )}
            {canShowResults && view.failed.length > 0 && (
                <FailedClassesNote classes={view.failed} onRetry={summary.reload} t={t} />
            )}
            {canShowResults && (
                <ClassLevelsCard
                    academicYear={academicYear}
                    classId={classId}
                    showsClass={view.showsClass}
                    version={summary.version}
                    onlyWithLevels={!view.hasScores}
                />
            )}
            {canShowResults && !view.hasScores && <FirstQuizCard />}
            {canShowResults && view.hasScores && (
                <>
                    <div className="ti-columns">
                        <CheckInCard
                            items={view.checkIns}
                            support={view.support}
                            hasRounds={view.rounds.length > 0}
                            showsClass={view.showsClass}
                            sendingKey={sendingKey}
                            onSend={send}
                            onRespond={respond}
                            onShowRounds={() => setShowsRounds(true)}
                        />
                        <DoNextCard items={view.doNext} showsClass={view.showsClass} onRespond={respond} />
                    </div>
                </>
            )}

            <QuickLinks />

            {respondUi}
            {showsRounds && (
                <Suspense fallback={null}>
                    <RoundsDialog
                        rounds={view.rounds}
                        locale={locale}
                        addingId={addingId}
                        onAddStudents={addStudents}
                        onChanged={summary.reload}
                        onClose={() => setShowsRounds(false)}
                    />
                </Suspense>
            )}
            {showsGuide && (
                <Suspense fallback={null}>
                    <TeacherGuide onClose={() => setShowsGuide(false)} />
                </Suspense>
            )}
            {groupTarget && (
                <Suspense fallback={null}>
                    <LiveGroupDialog target={groupTarget} onClose={() => setGroupTarget(null)} />
                </Suspense>
            )}
        </div>
    );
};

export default ImprovementDashboard;
