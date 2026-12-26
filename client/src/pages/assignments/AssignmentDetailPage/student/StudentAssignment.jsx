import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import StudentTop from '../../../../components/student/answers/StudentTop';
import { SailScene } from '../../../../components/student/question/Scenes';
import { dayText } from '../../../../utils/studentWork';
import { collectAssignmentResources, getSafeUrl } from '../utils/assignmentDetailPresentation';
import { studentAssignmentView } from './studentAssignmentView';
import YourAnswers from './YourAnswers';
import '../../../../components/student/studentPortal.css';
import '../../../../components/student/question/question.css';
import '../../../../components/student/answers/studentAnswers.css';
import './StudentAssignment.css';

const MY_WORK = '/portal/my-assignments';

const NewTabIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M13 5h6v6M19 5l-9 9M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const NewTabLink = ({ href, className, children }) => {
  const { t } = useTranslation('assignments');
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <NewTabIcon />
      <span className="asg-hidden">{t('myPage.newTab')}</span>
    </a>
  );
};

/** The one thing to do. */
const Action = ({ view, assignment }) => {
  const { t } = useTranslation('assignments');
  const label = view.action ? t(`myPage.action.${view.action}`) : '';
  if (view.action === 'open') {
    return (
      <>
        <NewTabLink className="sp-button sa-main" href={view.url}>{label}</NewTabLink>
        <p className="asg-help">{t('myPage.formHelp')}</p>
      </>
    );
  }
  if (view.action) {
    const id = view.kind === 'quiz' ? view.quizId : assignment.id;
    return <Link className="sp-button sa-main" to={`/portal/practice/${id}`}>{label}</Link>;
  }
  if (view.kind === 'form' && view.stage === 'todo') return <p className="asg-help">{t('myPage.noLink')}</p>;
  return null;
};

/** "Finish by tomorrow, 27 December", or what happened to that day. */
const Finish = ({ view }) => {
  const { t, i18n } = useTranslation('assignments');
  if (!['todo', 'closed'].includes(view.stage)) return null;
  const date = view.due ? dayText(view.due.date, i18n.language, { timeZone: 'UTC' }) : '';
  const parts = [];
  if (view.isPast) parts.push(t('myPage.closed.day', { date }));
  else if (view.due && view.stage === 'todo') parts.push(t(`myPage.finish.${view.due.when}`, { date }));
  if (view.stage === 'closed') parts.push(t(`myPage.closed.${['quiz', 'form'].includes(view.kind) ? 'quiz' : 'work'}`));
  else if (view.isPast && view.canSendLate) parts.push(t('myPage.closed.late'));
  return parts.length ? <p className="asg-due">{parts.join(' ')}</p> : null;
};

const Sent = ({ view }) => {
  const { t } = useTranslation('assignments');
  return (
    <p className="asg-sent" role="status">
      <strong>{t('myPage.sent.title')}</strong>
      {[t(`myPage.sent.${view.reason}`), view.isLate ? t('myPage.sent.late') : ''].filter(Boolean).join(' ')}
    </p>
  );
};

// At most two digits after the point, and none that say nothing: 4.5, not 4.50.
const short = (value) => String(Number(value.toFixed(2)));

const Marked = ({ view }) => {
  const { t } = useTranslation('assignments');
  const { mark, comment } = view;
  return (
    <>
      {mark ? (
        <p className="asg-mark">
          {t('myPage.mark')} <strong>{mark.max ? t('myPage.markOf', { score: short(mark.score), max: short(mark.max) }) : short(mark.score)}</strong>
        </p>
      ) : <p className="asg-mark">{t('myPage.markOut')}</p>}
      {comment ? <p className="asg-comment"><strong>{t('myPage.teacherSays')}</strong> <bdi>{comment}</bdi></p> : null}
    </>
  );
};

const FromTeacher = ({ assignment }) => {
  const { t } = useTranslation('assignments');
  const resources = collectAssignmentResources(assignment);
  const classroomUrl = getSafeUrl(assignment.classroom?.url);
  const instructions = String(assignment.instructions || '').trim();
  if (!instructions && !resources.length && !classroomUrl) return null;
  return (
    <section className="asg-teacher" aria-labelledby="asg-teacher">
      <h2 id="asg-teacher">{t('myPage.fromTeacher')}</h2>
      {instructions ? <p className="asg-instructions" dir="auto">{instructions}</p> : null}
      {resources.length || classroomUrl ? (
        <ul className="asg-links">
          {resources.map(({ key, url, title }) => (
            <li key={key}>{url ? <NewTabLink href={url}><bdi>{title}</bdi></NewTabLink> : <bdi>{title}</bdi>}</li>
          ))}
          {classroomUrl ? <li><NewTabLink href={classroomUrl}>{t('detail.classroomTitle')}</NewTabLink></li> : null}
        </ul>
      ) : null}
    </section>
  );
};

const LessonPlans = ({ lessonPlans }) => {
  const { t, i18n } = useTranslation('assignments');
  if (!lessonPlans.length) return null;
  return (
    <section aria-labelledby="asg-lessons">
      <h2 id="asg-lessons">{t('myPage.lessons')}</h2>
      <ul className="asg-lessons">
        {lessonPlans.map((lesson) => (
          <li key={lesson.id || `${lesson.title}-${lesson.date}`}>
            <bdi>{lesson.title || t('detail.lessonPlan')}</bdi>
            {lesson.date ? <span>{dayText(lesson.date, i18n.language)}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
};

const Page = ({ top, children }) => {
  const { i18n } = useTranslation();
  return (
    <div className="sp-page sp-headings sq sa asg" dir={i18n.dir()}>
      <StudentTop scene={<SailScene />}>{top}</StudentTop>
      <div className="sa-body">{children}</div>
    </div>
  );
};

/** One assignment, as the student sees it. */
export const StudentAssignment = ({ assignment, lessonPlans }) => {
  const { t } = useTranslation('assignments');
  const [now] = useState(() => Date.now());
  const view = studentAssignmentView(assignment, now);
  const { questionCount } = assignment.inAppQuiz || {};
  const facts = view.kind === 'quiz' && view.stage === 'todo' ? [
    questionCount ? t('myPage.questions', { count: questionCount }) : '',
    assignment.gradebookMarks ? t('myPage.marks', { count: assignment.gradebookMarks }) : ''
  ].filter(Boolean).join(' · ') : '';

  return (
    <Page
      top={(
        <>
          <p className="asg-type">{assignment.assignmentType?.name || t('detail.assignment')}</p>
          <h1 dir="auto">{assignment.title || t('detail.assignment')}</h1>
          {assignment.summary ? <p className="asg-summary" dir="auto">{assignment.summary}</p> : null}
          {assignment.subject?.name ? <p dir="auto">{assignment.subject.name}</p> : null}
          <Finish view={view} />
          {facts ? <p className="asg-facts">{facts}</p> : null}
          {view.stage === 'todo' ? <Action view={view} assignment={assignment} /> : null}
          {view.stage === 'sent' ? <Sent view={view} /> : null}
          {view.stage === 'marked' ? <Marked view={view} /> : null}
        </>
      )}
    >
      {/* The app hears about a Google Form only later, so it never says "not sent". */}
      {view.kind === 'form' && ['todo', 'closed'].includes(view.stage) ? (
        <p className="asg-line"><strong>{t('myPage.sentAlready.title')}</strong> {t('myPage.sentAlready.text')}</p>
      ) : null}
      <FromTeacher assignment={assignment} />
      {view.showsQuestions ? <YourAnswers assignmentId={assignment.id} quizId={view.kind === 'quiz' ? view.quizId : null} /> : null}
      <LessonPlans lessonPlans={lessonPlans} />
      {view.stage === 'sent' ? <p><Link className="asg-more" to={MY_WORK}>{t('myPage.otherWork')}</Link></p> : null}
    </Page>
  );
};

export const StudentAssignmentLoading = () => {
  const { t } = useTranslation('assignments');
  return (
    <Page top={<h1>{t('detail.assignment')}</h1>}>
      <div className="sp-loading" role="status" aria-label={t('myPage.loading')}><span /><span /></div>
    </Page>
  );
};

/** The work is not there for this student, or it did not load. */
export const StudentAssignmentMissing = ({ isMissing, onRetry }) => {
  const { t } = useTranslation('assignments');
  const name = isMissing ? 'missing' : 'failed';
  return (
    <Page
      top={(
        <div role="alert">
          <h1>{t(`myPage.${name}.title`)}</h1>
          <p>{t(`myPage.${name}.text`)}</p>
          {isMissing ? null : <button type="button" className="sp-button sa-main" onClick={onRetry}>{t('myPage.tryAgain')}</button>}
        </div>
      )}
    />
  );
};
