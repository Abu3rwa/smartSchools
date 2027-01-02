import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { selectUser } from '../../../../../../store/slices/authSlice';
import { selectPendingCount } from '../../../../../../store/slices/substitutionsSlice';
import { selectCurrentAcademicYear } from '../../../../../../store/slices/uiSlice';
import useRespond from '../../../../../../components/curriculumLoop/respond/useRespond';
import useAddStudents from '../../hooks/useAddStudents';
import useLessonPlanShortcut from '../../hooks/useLessonPlanShortcut';
import useNowMinutes from '../../hooks/useNowMinutes';
import useStudentMessages from '../../hooks/useStudentMessages';
import useTeacherSummary from '../../hooks/useTeacherSummary';
import useTimetable from '../../hooks/useTimetable';
import {
    academicExcellenceLink,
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

const lastClassKey = (userId) => `dashboard.lastClass:${userId}`;

const readLastClass = (userId) => {
    try {
        return window.localStorage.getItem(lastClassKey(userId)) || '';
    } catch {
        return '';
    }
};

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
    const user = useSelector(selectUser);
    const userId = user?._id || user?.id || '';
    const pendingCount = useSelector(selectPendingCount);
    const academicYear = useSelector(selectCurrentAcademicYear);
    const nowMinutes = useNowMinutes();
    const timetable = useTimetable(userId);
    // One class at a time: the one tapped, else the next one today, else the
    // one looked at last, else the first.
    const [picked, setPicked] = useState('');
    const [lastClass] = useState(() => readLastClass(userId));
    const dayNext = getNextClass(timetable.todaySchedule, nowMinutes);
    const wanted = picked || (timetable.loading ? null : String(dayNext?.row?.class?._id || '') || lastClass);
    const summary = useTeacherSummary(academicYear, wanted);
    const { send, sendingKey } = useStudentMessages({ onSent: summary.reload });
    const { openLessonPlan, opening } = useLessonPlanShortcut();
    const [groupTarget, setGroupTarget] = useState(null);
    const [showsRounds, setShowsRounds] = useState(false);
    const [showsGuide, setShowsGuide] = useState(false);
    const navigate = useNavigate();
    const { openRespond, respondUi } = useRespond({ onChanged: summary.reload });
    const { addStudents, addingId } = useAddStudents({ onAdded: summary.reload });

    useEffect(() => {
        if (!userId || !summary.classId) return;
        try {
            window.localStorage.setItem(lastClassKey(userId), summary.classId);
        } catch {
            // Storage can be full or blocked; the first class is the fallback.
        }
    }, [userId, summary.classId]);

    const locale = i18n.resolvedLanguage || i18n.language;
    const allClasses = summary.classes || NO_CLASSES;
    const classOptions = summary.classOptions || NO_CLASSES;
    // Until the teacher taps a class, the day line follows the whole day.
    const chosenClass = classOptions.find((option) => option.id === picked);
    const next = chosenClass
        ? getNextClass(rowsOfClass(timetable.todaySchedule, chosenClass.id), nowMinutes)
        : dayNext;
    const nextRow = next?.row;

    const preparation = useMemo(() => prepareNextClass(allClasses, nextRow), [allClasses, nextRow]);
    const view = useMemo(() => ({
        classes: allClasses,
        failed: allClasses.filter((entry) => entry.status === 'failed'),
        hasScores: allClasses.some((entry) => entry.status === 'ready'),
        doNext: selectDoNext(allClasses),
        checkIns: selectCheckIns(allClasses),
        support: summarizeSupport(allClasses),
        rounds: selectRounds(allClasses)
    }), [allClasses]);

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
                subRequestsCount={pendingCount?.count ?? 0}
                classOptions={classOptions}
                classId={picked || summary.classId}
                onSelectClass={setPicked}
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
            {/* Read beside the summary, not after it. */}
            {wanted !== null && !summary.error && !allFailed && (
                <ClassLevelsCard
                    academicYear={academicYear}
                    classId={wanted}
                    version={summary.version}
                    onlyWithLevels={summary.loading || !view.hasScores}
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
                            showsClass={false}
                            sendingKey={sendingKey}
                            onSend={send}
                            onRespond={respond}
                            onShowRounds={() => setShowsRounds(true)}
                        />
                        <DoNextCard items={view.doNext} showsClass={false} onRespond={respond} />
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
