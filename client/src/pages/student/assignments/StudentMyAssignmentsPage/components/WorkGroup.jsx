import { useMemo } from 'react';
import WorkRow from '../../../../../components/student/WorkRow';
import useWorkText from '../../../../../components/student/useWorkText';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';
import { useTranslation } from 'react-i18next';
import { buildAssessmentExpectation } from '../../../../../utils/assessmentExpectation';
import { formatRelativeTime } from '../../../../../utils/relativeTime';
import { buildWorkRow } from '../../../../../utils/studentWork';

const expectationOf = (item, t, locale) => {
  // Writing keeps its feedback in its own workspace. The row already says
  // when the work is due, so only another closing day is added here.
  if (!item.assessmentKind || item.assessmentKind === 'writing') return [];
  const closesAt = item.closesAt === item.dueDate ? null : item.closesAt;
  return buildAssessmentExpectation({ ...item, dueDate: null, closesAt }, t, locale);
};

// English names inside Arabic text must not change the order of the parts.
const isolate = (text) => `\u2068${text}\u2069`;

const WorkDetails = ({ item, row, view }) => {
  const { t: common } = useTranslation();
  const { t, locale } = useWorkText();
  const marks = Number(item.gradebookMarks);
  const showsSkill = row.skill && view !== 'skill' && !row.title.toLowerCase().includes(row.skill.toLowerCase());
  const line = [
    view === 'subject' ? '' : row.subject,
    showsSkill ? t('work.skill', { name: isolate(row.skill) }) : '',
    marks > 0 ? t('student.card.marks', { value: marks }) : '',
  ].filter(Boolean).map(isolate).join(' · ');
  const expectation = expectationOf(item, common, locale).join(' · ');
  const sync = row.sync
    ? t(row.sync.key, { time: row.sync.time ? formatRelativeTime(row.sync.time, locale) : '' })
    : '';

  return [line, expectation, sync].filter(Boolean)
    .map((text) => <p className="sp-row-line" key={text}>{text}</p>);
};

const WorkGroup = ({ group, name, view, categories }) => {
  const { t } = useWorkText();
  const rows = useMemo(() => group.items.map((item) => ({ item, row: buildWorkRow(item) })), [group.items]);

  return (
    <section className="my-work-group">
      <div className="my-work-group-head">
        <h2 dir="auto">{name}</h2>
        <span>
          {group.left > 0
            ? t('work.count.todo', { value: group.left })
            : t('work.count.done', { value: group.items.length })}
        </span>
      </div>
      <ul className="sp-rows">
        {rows.map(({ item, row }) => {
          const category = categories.get(row.category);
          return (
            <WorkRow
              key={row.id}
              row={row}
              type={category?.label}
              color={category?.color}
              badge={item.assessmentKind ? <AssessmentKindBadge kind={item.assessmentKind} /> : null}
              details={<WorkDetails item={item} row={row} view={view} />}
            />
          );
        })}
      </ul>
    </section>
  );
};

export default WorkGroup;
