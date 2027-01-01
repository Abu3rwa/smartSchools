import { Link } from 'react-router-dom';
import usePlpText from '../hooks/usePlpText';
import { groupTasks, hasOpenWork, isOpenTask, nextTask } from '../utils/studentPlp';

/** The one task to do now, like "Do this next" on the dashboard. */
const PlpNextTask = ({ plp }) => {
  const { t, day, label } = usePlpText();
  const { tasks, tasksState } = plp;
  // The list keeps its place while it loads. An error is told where the list is.
  if (tasks.length === 0 && tasksState !== 'ready') return null;
  const task = nextTask(tasks);

  if (!task) {
    return (
      <div className="student-next">
        <div className="student-next-main">
          <h2>{t('next.allDone')}</h2>
          <p>{t('next.allDoneText')}</p>
        </div>
      </div>
    );
  }

  const isLate = groupTasks([task])[0].key === 'late';
  const isLinked = hasOpenWork(task) && task.work.to;
  return (
    <div className="student-next">
      <div className="student-next-main">
        <p className="student-next-top">
          <span>{t('next.title')}</span>
          {task.dueDate ? <span>{t(isLate ? 'tasks.wasDue' : 'due', { date: day(task.dueDate) })}</span> : null}
          <span>{t('tasksToDo', { count: tasks.filter(isOpenTask).length })}</span>
        </p>
        <h2 dir="auto">{task.title}</h2>
        {task.plpGoal?.title ? <p>{t('tasks.goal')} <bdi>{task.plpGoal.title}</bdi></p> : null}
      </div>
      <Link className="sp-button student-next-button" to={isLinked ? task.work.to : '?tab=my-tasks'}>
        {isLinked ? label('work.open', task.work.kind) : t('next.doTask')}
      </Link>
    </div>
  );
};

export default PlpNextTask;
