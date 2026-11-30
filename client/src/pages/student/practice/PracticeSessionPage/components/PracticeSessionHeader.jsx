import React from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowLeft } from 'react-icons/hi';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';

const PracticeSessionHeader = ({ onBack, assignment = null, categoryMeta = null }) => {
    const { t, i18n } = useTranslation('studentPractice');
    const isArabic = String(i18n.resolvedLanguage || '').startsWith('ar');
    const title = assignment?.title || '';
    const categoryText = categoryMeta
        ? (isArabic && categoryMeta.labelAr
            ? categoryMeta.labelAr
            : categoryMeta.label || categoryMeta.key)
        : '';
    const marks = Number(assignment?.gradebookMarks);
    const showMarks = Number.isFinite(marks) && marks > 0;
    const showContext = Boolean(title && categoryText);

    return (
        <header className="practice-session-header-block">
            <button className="back-link" onClick={onBack}>
                <HiOutlineArrowLeft size={16} /> {t('session.header.back')}
            </button>
            {showContext ? (
                <div className="practice-context">
                    <h1 className="practice-context-title">{title}</h1>
                    <div className="practice-context-meta">
                        {assignment?.assessmentKind ? (
                            <AssessmentKindBadge kind={assignment.assessmentKind} />
                        ) : null}
                        {categoryText ? (
                            <span
                                className="practice-context-category"
                                style={categoryMeta?.color
                                    ? { '--category-color': categoryMeta.color }
                                    : undefined}
                            >
                                {categoryText}
                            </span>
                        ) : null}
                        {showMarks ? (
                            <span className="practice-context-marks">
                                {t('session.context.marks', { value: marks })}
                            </span>
                        ) : null}
                    </div>
                    {categoryText ? (
                        <p className="practice-context-note">
                            {t('session.context.countsToward', { category: categoryText })}
                        </p>
                    ) : null}
                </div>
            ) : null}
        </header>
    );
};

export default PracticeSessionHeader;