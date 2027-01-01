import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import usePlpText from '../hooks/usePlpText';
import { groupTasks } from '../utils/studentPlp';
import PlpState from './PlpState';
import PlpTaskCard from './PlpTaskCard';

/** My tasks. Typed notes stay here until they are submitted. */
const PlpTasks = ({ plp }) => {
  const { t } = usePlpText();
  const { tasks, tasksState, retryTasks, submitTask } = plp;
  const [drafts, setDrafts] = useState({});
  const groups = useMemo(() => groupTasks(tasks), [tasks]);

  const changeDraft = (taskId, change) => setDrafts((all) => ({ ...all, [taskId]: { ...all[taskId], ...change } }));

  const submit = async (taskId, text) => {
    const { ok, message } = await submitTask(taskId, text);
    if (!ok) {
      toast.error(message || t('tasks.submitError'));
      return false;
    }
    toast.success(t('tasks.submitted'));
    setDrafts((all) => ({ ...all, [taskId]: undefined }));
    return true;
  };

  if (tasks.length === 0) {
    return tasksState === 'ready'
      ? <p className="sp-note">{t('tasks.empty')}</p>
      : <PlpState state={tasksState} error={t('tasks.error')} onRetry={retryTasks} />;
  }

  return groups.map((group) => (
    <section key={group.key} aria-labelledby={`student-plp-${group.key}`}>
      <h2 id={`student-plp-${group.key}`}>{t(`tasks.groups.${group.key}`)}</h2>
      <ul className="student-plp-tasks">
        {group.tasks.map((task) => (
          <PlpTaskCard
            key={task._id}
            task={task}
            late={group.key === 'late'}
            draft={drafts[task._id]}
            onChange={(change) => changeDraft(task._id, change)}
            onSubmit={(text) => submit(task._id, text)}
          />
        ))}
      </ul>
    </section>
  ));
};

export default PlpTasks;
