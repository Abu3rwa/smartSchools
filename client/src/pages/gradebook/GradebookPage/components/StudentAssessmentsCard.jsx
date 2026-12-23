import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineClipboardCopy, HiOutlineX } from 'react-icons/hi';
import { useTranslation } from 'react-i18next';
import useFocusTrap from '../../../../hooks/useFocusTrap';
import { gradePercentage } from '../utils/gradeAverage';
import { cleanComment, formatAssessmentDate } from '../utils/gradebookComments';

/** One student's assessments for the month: a single category, or all of them when `category` is null. */
const StudentAssessmentsCard = ({
    studentName,
    category = null,
    monthLabel,
    average,
    tone,
    assessments,
    getTone,
    canCopyComments,
    onCopyComments,
    onClose
}) => {
    const { t, i18n } = useTranslation(['gradebook']);
    const cardRef = useRef(null);
    const closeRef = useRef(null);
    useFocusTrap({ active: true, containerRef: cardRef, initialFocusRef: closeRef, onEscape: onClose });

    const categoryLabel = (name) => t(`gradebook:categories.${name}`, { defaultValue: name });

    return createPortal(
        <div
            className="modal-overlay assessments-overlay"
            onMouseDown={(event) => event.target === event.currentTarget && onClose()}
        >
            <div
                ref={cardRef}
                className="modal assessments-card"
                style={{ '--col': tone }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="assessments-card-title"
                tabIndex={-1}
            >
                <header className="assessments-card__header">
                    <div className="assessments-card__heading">
                        <h2 id="assessments-card-title"><bdi>{studentName}</bdi></h2>
                        <p>
                            <strong>{category ? categoryLabel(category) : t('gradebook:table.allAssessments')}</strong>
                            {' · '}
                            {monthLabel}
                        </p>
                    </div>
                    <button
                        ref={closeRef}
                        type="button"
                        className="assessments-card__close"
                        onClick={onClose}
                        aria-label={t('gradebook:table.closeAssessments')}
                    >
                        <HiOutlineX size={20} />
                    </button>
                    <div className="assessments-card__summary">
                        {average && (
                            <span className="assessments-card__average">
                                {t('gradebook:table.average')}
                                <bdi dir="ltr"><strong>{average.mark}</strong>/{average.scale}</bdi>
                                {average.band && (
                                    <span className="gradebook-cell__letter" dir="ltr" style={{ '--band': average.band.color }}>
                                        {average.band.grade}
                                    </span>
                                )}
                            </span>
                        )}
                        <button
                            type="button"
                            className="assessments-card__copy"
                            onClick={onCopyComments}
                            disabled={!canCopyComments}
                        >
                            <HiOutlineClipboardCopy size={16} />
                            {t('gradebook:table.copyComments')}
                        </button>
                    </div>
                </header>

                {assessments.length === 0 ? (
                    <p className="assessments-card__empty">{t('gradebook:table.noAssessments')}</p>
                ) : (
                    // Focusable so the keyboard can scroll a long list.
                    <ul className="assessments-card__list" tabIndex={0} aria-label={t('gradebook:table.assessmentsList')}>
                        {assessments.map((assessment) => {
                            const comment = cleanComment(assessment.remarks);
                            const percentage = gradePercentage(assessment);
                            return (
                                <li key={assessment._id || `${assessment.category}-${assessment.title}-${assessment.date}`}>
                                    <div className="assessments-card__title">
                                        <strong>
                                            <bdi>{assessment.title || t('gradebook:table.untitledAssessment')}</bdi>
                                        </strong>
                                        <span className="assessments-card__meta">
                                            {formatAssessmentDate(assessment.date, i18n.language)}
                                            {!category && (
                                                <span className="assessments-card__category" style={{ '--col': getTone(assessment.category) }}>
                                                    {categoryLabel(assessment.category)}
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                    <span className="assessments-card__marks">
                                        <strong dir="ltr">{assessment.marks}/{assessment.maxMarks}</strong>
                                        {percentage !== null && <span dir="ltr">{Number(percentage.toFixed(1))}%</span>}
                                    </span>
                                    {comment && <p className="assessments-card__comment"><bdi>{comment}</bdi></p>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>,
        document.body
    );
};

export default StudentAssessmentsCard;
