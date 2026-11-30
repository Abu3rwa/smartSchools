import { useTranslation } from 'react-i18next';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';
import { isHiddenStandardKind } from '../../../../../utils/assessmentKind';

/**
 * Assignment header with standard info and mastery stats. Uses CSS class: history-header.
 */
export default function PracticeHistoryAssignmentHeader({ assignment, mastery }) {
    const { t } = useTranslation('studentPractice');

    if (!assignment) return null;

    const hidesStandard = isHiddenStandardKind(assignment.assessmentKind);

    return (
        <div className="history-header">
            {hidesStandard ? (
                <>
                    <h2>{assignment.title || t('assessmentKinds.unknown')}</h2>
                    <AssessmentKindBadge kind={assignment.assessmentKind} />
                </>
            ) : (
                <>
                    <span
                        style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.78rem',
                            color: 'var(--primary-600)',
                        }}
                    >
                        {assignment.standard?.code}
                    </span>
                    <h2>{assignment.standard?.name}</h2>
                    <p
                        style={{
                            fontSize: '0.85rem',
                            color: 'var(--text-secondary)',
                            marginTop: 4,
                        }}
                    >
                        {assignment.standard?.description}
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
                                color: mastery.isMastered
                                    ? 'var(--success-600, #059669)'
                                    : 'var(--warning-600, #d97706)',
                            }}
                        >
                            {mastery.isMastered ? t('history.mastered') : t('history.inProgress')}
                        </strong>
                    </span>
                    <span>
                        {t('history.score')}: <strong>{mastery.correctCount}/{mastery.totalAttempts}</strong>
                    </span>
                    <span>
                        {t('history.accuracy')}: <strong>{mastery.percentage}%</strong>
                    </span>
                </div>
            )}
        </div>
    );
}
