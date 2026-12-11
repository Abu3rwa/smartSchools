import { REPORT_SOURCES, REPORT_SECTIONS } from './reportGeneratorConfig.js';

// Labels live in the `reportGenerator` namespace: the same option list serves
// EN and AR without either language being baked into this module.
export const REPORT_TYPE_OPTIONS = [
  { value: 'weekly', labelKey: 'reportType.weekly' },
  { value: 'monthly', labelKey: 'reportType.monthly' },
  { value: 'quarterly', labelKey: 'reportType.quarterly' },
  { value: 'yearly', labelKey: 'reportType.yearly' },
  { value: 'custom', labelKey: 'reportType.custom' }
];

export const LANGUAGE_OPTIONS = [
  { value: 'en', labelKey: 'languageEnglish' },
  { value: 'ar', labelKey: 'languageArabic' },
  { value: 'fr', labelKey: 'languageFrench' },
  { value: 'es', labelKey: 'languageSpanish' },
  { value: 'pt', labelKey: 'languagePortuguese' },
  { value: 'tr', labelKey: 'languageTurkish' },
  { value: 'ur', labelKey: 'languageUrdu' }
];

export const SOURCES = REPORT_SOURCES.map(({ key, defaultEnabled }) => ({
  key,
  default: defaultEnabled
}));

export const SECTIONS = REPORT_SECTIONS.map(({ key, defaultMaxWords }) => ({
  key,
  defaultMaxWords
}));

export const DRAFT_STATUSES = {
  DRAFT: 'draft',
  APPROVED: 'approved',
  SENDING: 'sending',
  SENT: 'sent',
  PARTIAL: 'partial',
  UNKNOWN: 'unknown',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
};

export const createDefaultFormData = () => ({
  classId: '',
  studentId: '',
  subjectId: '',
  reportType: 'monthly',
  primaryLanguage: 'en',
  secondaryLanguage: '',
  dateRange: {
    startDate: '',
    endDate: ''
  },
  customPrompt: '',
  teacherRemark: '',
  sources: SOURCES.filter(s => s.default).map(s => s.key),
  sections: SECTIONS.map(s => ({
    key: s.key,
    enabled: true,
    maxWords: s.defaultMaxWords
  })),
  profileId: '',
  recipients: {
    student: true,
    mother: true,
    father: true,
    guardian: true,
    teacher: false
  }
});
