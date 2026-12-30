import { Link } from 'react-router-dom';
import SupportProgress from '../../../../../components/curriculumLoop/SupportProgress';
import { STEPS, markingLink, outcomesOf } from '../../../../../utils/supportSteps';

// The same button as on the dashboard for a student whose help was not enough.
const HELP_LABELS = { [STEPS.NOT_READY]: 'responses.verbs.support', [STEPS.QUIZ_NOT_PASSED]: 'responses.verbs.helpAgain' };

/** Where each helped student is on this standard, in the dashboard's own words. */
const SupportRounds = ({ rounds, studentsById, quizFor, onHelpStudent, recheck, busy, t }) => (
  <section className="unit-results-rounds" aria-label={t('responses.rounds.title')}>
    <p className="unit-results-students-title">{t('responses.rounds.title')}</p>
    {rounds.map((round) => {
      const people = outcomesOf(round).filter((student) => studentsById.has(String(student.studentId)));
      const openQuiz = quizFor?.(round);
      const names = people.map((student) => studentsById.get(String(student.studentId)).name).join(', ');
      return (
        <div key={round.id} className="unit-results-round">
          <ul>
            {people.map((student) => {
              const { name } = studentsById.get(String(student.studentId));
              const helpLabel = HELP_LABELS[student.step] && t(HELP_LABELS[student.step]);
              return (
                <li key={student.studentId}>
                  <span>
                    <span dir="auto">{name}</span>
                    <SupportProgress step={student.step} percent={student.quiz?.percent ?? null} />
                  </span>
                  {student.step === STEPS.WAITING_FOR_MARKING && (
                    <Link className="teacher-ae-btn" to={markingLink(student.quiz)} aria-label={`${t('responses.verbs.mark')}: ${name}`}>
                      {t('responses.verbs.mark')}
                    </Link>
                  )}
                  {helpLabel && onHelpStudent && (
                    <button
                      type="button"
                      className="teacher-ae-btn"
                      disabled={busy}
                      aria-label={`${helpLabel}: ${name}`}
                      onClick={() => onHelpStudent(String(student.studentId))}
                    >
                      {helpLabel}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {openQuiz && (
            <button
              type="button"
              className="teacher-ae-btn"
              disabled={busy || recheck?.exhausted}
              aria-label={`${t('responses.verbs.reportQuiz')}: ${names}`}
              onClick={openQuiz}
            >
              {t('responses.verbs.reportQuiz')}
            </button>
          )}
        </div>
      );
    })}
    {recheck?.atLimit > 0 && (
      <p className="unit-results-students-hint">{t('responses.afterRecheck.limit', { count: recheck.atLimit, max: recheck.cap })}</p>
    )}
  </section>
);

export default SupportRounds;
