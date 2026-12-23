import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowLeft } from 'react-icons/hi';
import useStudentAssessmentResultData from './hooks/useStudentAssessmentResultData';
import AssessmentKindBadge from '../../../../components/shared/AssessmentKindBadge';
import QuizQuestionResults from '../../../../components/shared/QuizQuestionResults';
import { isHiddenStandardKind } from '../../../../utils/assessmentKind';
import { formatStandardName } from '../../../../utils/standardLabel';
import './StudentAssessmentResultsPage.css';

const formatNumber = (value, locale) => {
  if (value === null || value === undefined || value === '') return '—';
  const tag = locale.startsWith('ar') ? 'ar-EG-u-nu-arab' : locale;
  try {
    return new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(value);
  } catch {
    return String(value);
  }
};

const formatDate = (value, locale) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const StudentAssessmentResultsPage = () => {
  const { t, i18n } = useTranslation(['assignments']);
  const locale = i18n.language?.startsWith('ar') ? 'ar-EG' : 'en-GB';
  const isArabic = Boolean(i18n.language?.startsWith('ar'));
  const { loading, result, error, backDestination } = useStudentAssessmentResultData();
  const categoryText = result?.gradebookCategory
    ? (isArabic && result.gradebookCategoryLabelAr
        ? result.gradebookCategoryLabelAr
        : result.gradebookCategoryLabel || result.gradebookCategory)
    : '';

  if (loading) {
    return (
      <div className="student-result-page">
        <div className="loading-container">
          <div className="spinner" />
        </div>
      </div>
    );
  }

  return (
    <div className="student-result-page">
      <Link to={backDestination} className="btn btn-ghost back-btn">
        <HiOutlineArrowLeft size={18} aria-hidden="true" />
        {t('student.results.back')}
      </Link>

      {error ? (
        <div className="result-card result-error" role="alert">
          <h1>
            {error.code === 'RESULTS_NOT_RELEASED'
              ? t('student.results.notReleased')
              : t('student.results.unavailableTitle')}
          </h1>
          <p>
            {error.code === 'RESULTS_NOT_RELEASED'
              ? t('student.results.notReleasedBody')
              : t('student.results.unavailableBody')}
          </p>
        </div>
      ) : result ? (
        <>
          <header className="result-card result-header">
            <p className="result-eyebrow">
              {t('student.results.title')}
              {result.assessmentKind ? <AssessmentKindBadge kind={result.assessmentKind} /> : null}
            </p>
            <h1>{result.title}</h1>
            <p className="result-meta">
              {[
                !isHiddenStandardKind(result.assessmentKind)
                  ? formatStandardName({ code: result.standard?.code, name: result.standard?.name })
                  : '',
                result.subject?.name,
                result.submittedAt
                  ? t('student.results.submittedOn', {
                      date: formatDate(result.submittedAt, locale),
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            <div className="result-stats">
              <div className="result-stat">
                <span>{t('student.results.score')}</span>
                <strong>
                  {formatNumber(result.score, locale)} / {formatNumber(result.maxScore, locale)}
                </strong>
              </div>
              <div className="result-stat">
                <span>{t('student.results.percentage')}</span>
                <strong>{formatNumber(result.percentage, locale)}%</strong>
              </div>
              <div className="result-stat">
                <span>{t('student.results.scale')}</span>
                <strong>{formatNumber(result.scale4, locale)}</strong>
              </div>
              <div className="result-stat">
                <span>{t('student.results.summary', {
                  correct: formatNumber(result.correctCount || 0, locale),
                  total: formatNumber(result.totalAnswered || 0, locale),
                })}</span>
                <strong className={result.isPassed ? 'pass' : 'fail'}>
                  {result.isPassed ? t('student.results.passed') : t('student.results.failed')}
                </strong>
              </div>
              {categoryText ? (
                <>
                  <div className="result-stat">
                    <span>{t('student.results.category')}</span>
                    <strong className="result-category-value">
                      <i
                        className="result-category-dot"
                        style={{ background: result.gradebookCategoryColor || 'var(--primary-500)' }}
                        aria-hidden="true"
                      />
                      {categoryText}
                    </strong>
                  </div>
                  <div className="result-stat">
                    <span>{t('student.results.gradebook')}</span>
                    <strong className="pass">{t('student.results.recorded')}</strong>
                  </div>
                </>
              ) : null}
            </div>
          </header>

          <QuizQuestionResults questions={result.questions} />
        </>
      ) : null}
    </div>
  );
};

export default StudentAssessmentResultsPage;
