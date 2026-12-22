import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineLightBulb } from 'react-icons/hi';
import { selectHasFeature } from '../../../../../../store/slices/schoolFeaturesSlice';

/** Shown when no class has a score yet: how to begin, instead of four empty cards. */
const FirstQuizCard = () => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.firstQuiz' });
    const hasStandardsPractice = useSelector((state) => selectHasFeature(state, 'standardsPractice'));
    const quizPath = hasStandardsPractice ? '/portal/standards/assign' : '/portal/assignments';

    return (
        <section className="td-card ti-first">
            <i aria-hidden="true"><HiOutlineLightBulb size={26} /></i>
            <h3>{t('title')}</h3>
            <p>{t('text')}</p>
            <Link className="ti-btn primary" to={quizPath}>{t('action')}</Link>
        </section>
    );
};

export default FirstQuizCard;
