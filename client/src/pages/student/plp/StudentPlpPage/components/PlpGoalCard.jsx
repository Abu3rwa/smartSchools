import usePlpText from '../hooks/usePlpText';
import { goalFeedback } from '../utils/studentPlp';

/** One goal: its steps, its dates and what the teacher says. */
const PlpGoalCard = ({ goal, tasks }) => {
  const { t, day, label } = usePlpText();
  const feedback = goalFeedback(goal, tasks);

  return (
    <li className="student-plp-goal">
      <div className="student-plp-card-head">
        <h3 dir="auto">{goal.title}</h3>
        <span className="student-plp-tag">{label('goalStatus', goal.status)}</span>
      </div>
      <p className="student-plp-meta">
        <span>{label('goalType', goal.goalType)}</span>
        {goal.checkInDate ? <span>{t('goals.checkIn', { date: day(goal.checkInDate) })}</span> : null}
      </p>
      {goal.successCriteria ? <p dir="auto"><strong>{t('goals.success')}</strong> {goal.successCriteria}</p> : null}
      {goal.milestones?.length > 0 ? (
        <ul className="student-plp-steps" aria-label={t('goals.steps')}>
          {goal.milestones.map((step, index) => (
            <li key={`${step.title}-${index}`} className={step.status === 'achieved' ? 'is-done' : undefined}>
              <span dir="auto">{step.title}</span>
              <span className="student-plp-meta">
                <span>{label('stepStatus', step.status)}</span>
                {step.targetDate ? <span>{t('due', { date: day(step.targetDate) })}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {goal.reviewOutcome || feedback.length > 0 ? (
        <div className="student-plp-feedback">
          <strong>{t('goals.feedback')}</strong>
          {goal.reviewOutcome ? <p>{label('review', goal.reviewOutcome)}</p> : null}
          {feedback.map((task) => (
            <p key={task._id}><bdi>{task.title}</bdi>: <bdi>{task.teacherFeedback}</bdi></p>
          ))}
        </div>
      ) : null}
    </li>
  );
};

export default PlpGoalCard;
