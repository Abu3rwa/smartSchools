import { useTranslation } from 'react-i18next';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';
import { isHiddenStandardKind } from '../../../../../utils/assessmentKind';
import { formatSkillUnderTitle, formatStandardName, formatStudentTitle } from '../../../../../utils/standardLabel';

/**
 * Assignment header with standard info and mastery stats. Uses CSS class: history-header.
 */
export default function PracticeHistoryAssignmentHeader({ assignment, mastery }) {
    const { t } = useTranslation('studentPractice');

    if (!assignment) return null;

    const hidesStandard = isHiddenStandardKind(assignment.assessmentKind);
    const finished = assignment.practiceProgress?.isComplete ? assignment.practiceProgress : null;
    const title = formatStudentTitle(assignment.title, assignment.standard) || formatStandardName(assignment.standard);
    const skill = formatSkillUnderTitle(title, assignment.standard);
    const statusLabel = mastery?.isMastered
        ? t('history.mastered')
        : finished
            ? t('dashboard.status.completed')
            : t('history.inProgress');
    const score = finished
        ? { correct: finished.correct, total: finished.answered }
        : { correct: mastery?.correctCount, total: mastery?.totalAttempts };
    const accuracy = finished?.answered > 0
        ? Math.round((finished.correct / finished.answered) * 100)
        : mastery?.percentage;

    return (
        <div className="history-header">
            {hidesStandard ? (
                <>
                    <h2>{assignment.title || t('assessmentKinds.unknown')}</h2>
                    <AssessmentKindBadge kind={assignment.assessmentKind} />
                </>
            ) : (
                <>
                    <h2>{title}</h2>
                    <p
                        style={{
                            fontSize: '0.85rem',
                            color: 'var(--text-secondary)',
                            marginTop: 4,
                        }}
                    >
                        {skill}
                    </p>
                </>
            )}

            {mastery && (
                <div
                    style={{
                        marginTop: 'var(--spacing-md)',
                        display: 'flex',
                        gap: 'var(--spacing-lg)',
                        fontSize: '0.85rem',
                        flexWrap: 'wrap',
                    }}
                >
                    <span>
                        {t('history.status')}:{' '}
                        <strong
                            style={{
                                color: mastery.isMastered || finished
                                    ? 'var(--success-600, #059669)'
                                    : 'var(--warning-600, #d97706)',
                            }}
                        >
                            {statusLabel}
                        </strong>
                    </span>
                    <span>
                        {t('history.score')}: <strong>{score.correct}/{score.total}</strong>
                    </span>
                    <span>
                        {t('history.accuracy')}: <strong>{accuracy}%</strong>
                    </span>
                </div>
            )}
        </div>
    );
}
