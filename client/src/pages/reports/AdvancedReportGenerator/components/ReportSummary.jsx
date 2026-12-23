import { useTranslation } from 'react-i18next';
import { LANGUAGE_OPTIONS, REPORT_TYPE_OPTIONS, SECTIONS } from '../constants';
import { plannedRecipients } from '../utils/recipientList';
import { formatReportDate, plannedRange } from '../utils/reportDates';

const labelOf = (options, value) => options.find((option) => option.value === value)?.labelKey;

// Everything the draft will be made from, so nothing is a surprise after the AI
// credits are spent. Each line links back to where it is chosen.
const ReportSummary = ({ formData, student, studentFailed, subjects, teacher, onEditStep }) => {
  const { t, i18n } = useTranslation(['reportGenerator']);
  const list = (items) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);

  const range = plannedRange(formData.reportType, formData.dateRange);
  const subject = subjects.find((item) => item._id === formData.subjectId);
  const sections = SECTIONS.filter((section, idx) => formData.sections[idx]?.enabled ?? true);
  const { list: people, missing } = plannedRecipients({
    student,
    recipients: formData.recipients,
    teacher
  });
  const familyCount = people.filter((person) => person.type !== 'teacher').length;

  const rows = [
    {
      key: 'student',
      step: 1,
      label: t('studentLabel'),
      value: [student?.firstName, student?.lastName].filter(Boolean).join(' ') || formData.studentId
    },
    {
      key: 'period',
      step: 1,
      label: t('periodLabel'),
      value: (
        <>
          {t(labelOf(REPORT_TYPE_OPTIONS, formData.reportType))}
          <span className="rg-summary-note">
            {range
              ? t('periodRange', {
                start: formatReportDate(range.start, i18n.language),
                end: formatReportDate(range.end, i18n.language)
              })
              : t('periodIncomplete')}
          </span>
        </>
      )
    },
    { key: 'subject', step: 1, label: t('subjectLabel'), value: subject?.name || t('allSubjects') },
    {
      key: 'languages',
      step: 1,
      label: t('languagesLabel'),
      value: list([formData.primaryLanguage, formData.secondaryLanguage]
        .filter(Boolean)
        .map((language) => t(labelOf(LANGUAGE_OPTIONS, language))))
    },
    {
      key: 'sources',
      step: 2,
      label: t('dataSourcesTitle'),
      value: list(formData.sources.map((source) => t(`source.${source}`)))
    },
    {
      key: 'sections',
      step: 2,
      label: t('sectionsTitle'),
      value: sections.length
        ? list(sections.map((section) => t(`section.${section.key}`)))
        : t('noSectionsSelected')
    },
    {
      key: 'recipients',
      step: 2,
      label: t('emailedTo'),
      value: studentFailed ? (
        <span className="rg-summary-warn">{t('addressesUnavailable')}</span>
      ) : !student?.complete ? (
        <span className="rg-skeleton rg-skeleton-people" role="status" aria-label={t('addressesLoading')} />
      ) : (
        <>
          {people.length > 0 && (
            <ul className="rg-summary-people">
              {people.map((person) => (
                <li key={person.email}>
                  <span dir="auto">{person.name || t(`recipient.${person.type}`)}</span>
                  {person.name && <span className="rg-summary-role">{t(`recipient.${person.type}`)}</span>}
                  <span className="rg-summary-email" dir="ltr">{person.email}</span>
                </li>
              ))}
            </ul>
          )}
          {missing.length > 0 && (
            <span className="rg-summary-note">
              {t('noAddressFor', { roles: list(missing.map((role) => t(`recipient.${role}`))) })}
            </span>
          )}
          {familyCount === 0 && <span className="rg-summary-warn">{t('noFamilyAddress')}</span>}
        </>
      )
    }
  ];

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('summaryTitle')}</h3>
        <span className="rg-hint">{t('summaryHint')}</span>
      </div>
      <dl className="rg-summary">
        {rows.map((row) => (
          <div key={row.key} className="rg-summary-row">
            <dt>{row.label}</dt>
            <dd dir="auto">{row.value}</dd>
            <dd className="rg-summary-edit">
              <button
                type="button"
                className="rg-link"
                aria-label={t('editField', { field: row.label })}
                onClick={() => onEditStep(row.step)}
              >
                {t('editAction')}
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

export default ReportSummary;
