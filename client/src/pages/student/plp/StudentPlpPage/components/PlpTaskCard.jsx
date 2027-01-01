import { useState } from 'react';
import { Link } from 'react-router-dom';
import usePlpText from '../hooks/usePlpText';
import { MAX_WORDS, countWords, hasOpenWork, isOpenTask, taskText } from '../utils/studentPlp';

const FIELDS = [['studentCompletionNote', 'note'], ['studentComment', 'comment']];

/** The work in the app that goes with the task. */
const PlpTaskWork = ({ task }) => {
  const { t, label, workName } = usePlpText();
  const { work } = task;
  if (work.state === 'closed') return isOpenTask(task) ? <p>{t('work.closed')}</p> : null;
  const isDone = ['done', 'handed_in'].includes(work.state);
  return (
    <div className="student-plp-work">
      <div>
        <p className="sp-row-top">
          <span className="sp-row-type">{label('work.kinds', work.kind)}</span>
          <span>{label('work.states', work.state)}</span>
          {work.score ? <span>{t('work.score', work.score)}</span> : null}
        </p>
        <p className="sp-row-title" dir="auto">{workName(work)}</p>
        {isOpenTask(task) && !isDone ? <p className="sp-row-line">{t('work.auto')}</p> : null}
      </div>
      {work.to ? (
        <Link className={`sp-button sp-button--auto${isDone ? ' sp-button--quiet' : ''}`} to={work.to} aria-label={`${isDone ? t('work.see') : label('work.open', work.kind)}: ${workName(work)}`}>
          {isDone ? t('work.see') : label('work.open', work.kind)}
        </Link>
      ) : null}
    </div>
  );
};

/** One task: what to do, what the teacher said, and the student's words. */
const PlpTaskCard = ({ task, late, draft, onChange, onSubmit }) => {
  const { t, day, label } = usePlpText();
  const [sending, setSending] = useState(false);
  const [writing, setWriting] = useState(false);
  const [needsNote, setNeedsNote] = useState(false);
  const text = taskText(task, draft);
  const tooLong = FIELDS.some(([field]) => countWords(text[field]) > MAX_WORDS);
  // Linked work ends the task by itself, so only other tasks have a note to send.
  const canWrite = isOpenTask(task) && !hasOpenWork(task);
  const isUnsent = ['assigned', 'in_progress', 'needs_revision'].includes(task.status);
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
    const sent = await onSubmit({ studentCompletionNote: note, studentComment: text.studentComment.trim() });
    setSending(false);
    if (sent) setWriting(false);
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
      {task.work ? <PlpTaskWork task={task} /> : null}
      {task.roundClosed && isUnsent ? <p>{t('tasks.roundClosed')}</p> : null}
      {canWrite && !writing ? (
        <button type="button" className="sp-button sp-button--auto student-plp-tell" onClick={() => setWriting(true)}>{t('tasks.tell')}</button>
      ) : null}
      {canWrite && writing ? (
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
          <div className="student-plp-buttons">
            <button type="submit" className="sp-button sp-button--auto" disabled={sending || tooLong}>{t('tasks.submit')}</button>
            <button type="button" className="sp-button sp-button--auto sp-button--quiet" onClick={() => setWriting(false)}>{t('tasks.hide')}</button>
          </div>
        </form>
      ) : null}
      {canWrite ? null : FIELDS.filter(([field]) => task[field]).map(([field, key]) => (
        <p key={key}><strong>{t(`tasks.${key}`)}:</strong> <bdi>{task[field]}</bdi></p>
      ))}
    </li>
  );
};

export default PlpTaskCard;
