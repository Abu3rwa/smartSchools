import { useState } from 'react';
import usePlpText from '../hooks/usePlpText';
import { MAX_WORDS, countWords, isOpenTask, taskText } from '../utils/studentPlp';

const FIELDS = [['studentCompletionNote', 'note'], ['studentComment', 'comment']];

/** One task: what to do, what the teacher said, and the student's words. */
const PlpTaskCard = ({ task, late, draft, onChange, onSubmit }) => {
  const { t, day, label } = usePlpText();
  const [sending, setSending] = useState(false);
  const [needsNote, setNeedsNote] = useState(false);
  const text = taskText(task, draft);
  const tooLong = FIELDS.some(([field]) => countWords(text[field]) > MAX_WORDS);
  const teacher = [task.assignedByTeacher?.firstName, task.assignedByTeacher?.lastName].filter(Boolean).join(' ');

  const change = (field, value) => {
    setNeedsNote(false);
    onChange({ [field]: value });
  };

  const submit = async (event) => {
    event.preventDefault();
    const note = text.studentCompletionNote.trim();
    if (!note) {
      setNeedsNote(true);
      return;
    }
    setSending(true);
    await onSubmit({ studentCompletionNote: note, studentComment: text.studentComment.trim() });
    setSending(false);
  };

  return (
    <li className="student-plp-task">
      <div className="student-plp-card-head">
        <h3 dir="auto">{task.title}</h3>
        <span className={`student-plp-tag${task.status === 'needs_revision' ? ' is-revise' : ''}`}>
          {label('taskStatus', task.status)}
        </span>
      </div>
      <p className="student-plp-meta">
        <span className={late ? 'sp-row-late' : undefined}>
          {task.dueDate ? t(late ? 'tasks.wasDue' : 'due', { date: day(task.dueDate) }) : t('tasks.noDue')}
        </span>
        {task.plpGoal?.title ? <span>{t('tasks.goal')} <bdi>{task.plpGoal.title}</bdi></span> : null}
        {teacher ? <span>{t('tasks.from')} <bdi>{teacher}</bdi></span> : null}
      </p>
      {task.instructions ? <p><strong>{t('tasks.instructions')}</strong> <bdi>{task.instructions}</bdi></p> : null}
      {task.teacherFeedback ? (
        <div className="student-plp-feedback"><strong>{t('goals.feedback')}</strong><p dir="auto">{task.teacherFeedback}</p></div>
      ) : null}
      {isOpenTask(task) ? (
        <form onSubmit={submit}>
          <div className="student-plp-fields">
            {FIELDS.map(([field, key]) => {
              const id = `student-plp-${key}-${task._id}`;
              const words = countWords(text[field]);
              const missing = needsNote && key === 'note';
              return (
                <div key={key}>
                  <label htmlFor={id}>{t(`tasks.${key}`)}</label>
                  <textarea
                    id={id}
                    rows={3}
                    dir="auto"
                    value={text[field]}
                    placeholder={t(`tasks.${key}Hint`)}
                    aria-describedby={`${id}-words`}
                    aria-invalid={missing || words > MAX_WORDS}
                    onChange={(event) => change(field, event.target.value)}
                  />
                  <p id={`${id}-words`} className={words > MAX_WORDS ? 'sp-row-late' : undefined}>
                    {t(words > MAX_WORDS ? 'tasks.tooLong' : 'tasks.words', { words, max: MAX_WORDS })}
                  </p>
                  {missing ? <p className="sp-row-late" role="alert">{t('tasks.needsNote')}</p> : null}
                </div>
              );
            })}
          </div>
          <button type="submit" className="sp-button sp-button--auto" disabled={sending || tooLong}>{t('tasks.submit')}</button>
        </form>
      ) : FIELDS.filter(([field]) => task[field]).map(([field, key]) => (
        <p key={key}><strong>{t(`tasks.${key}`)}:</strong> <bdi>{task[field]}</bdi></p>
      ))}
    </li>
  );
};

export default PlpTaskCard;
