import { useTranslation } from 'react-i18next';
import { getAssessmentKindLabelKey } from '../../utils/assessmentKind';
import './AssessmentKindBadge.css';

const AssessmentKindBadge = ({ kind, className = '' }) => {
    const { t } = useTranslation();

    if (!kind) return null;

    return (
        <span className={`assessment-kind-badge assessment-kind-badge--${kind} ${className}`.trim()}>
            {t(getAssessmentKindLabelKey(kind))}
        </span>
    );
};

export default AssessmentKindBadge;