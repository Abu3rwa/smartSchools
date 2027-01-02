import mongoose from 'mongoose';
import { inferAcademicYear, isValidAcademicYear } from '../utils/academicYear.js';
import { FEATURE_KEYS, getFeaturesForPlan } from '../constants/features.js';
import {
    createDefaultCurriculumSettings,
    DEFAULT_CURRICULUM_TEMPLATE_KEY,
    normalizeCurriculumSettings
} from '../services/curriculum/curriculumTemplateDefaults.js';
import {
    DEFAULT_ATTENDANCE_REMINDER_DELAY_MINUTES,
    DEFAULT_ATTENDANCE_REMINDER_ENABLED,
    MAX_ATTENDANCE_REMINDER_DELAY_MINUTES,
    MIN_ATTENDANCE_REMINDER_DELAY_MINUTES
} from '../utils/attendanceReminderSettings.js';
import {
    createDefaultAdmissionsPromotionSettings,
    normalizeAdmissionsPromotionSettings
} from '../utils/admissionsPromotionSettings.js';
import { DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS } from '../utils/studentGroupingReportSettings.js';
import { normalizeAcademicIntelligenceSettings } from '../utils/academicIntelligenceSettings.js';
import { normalizeAcademicExcellenceSettings } from '../utils/academicExcellenceSettings.js';

const starterFeatureDefaults = getFeaturesForPlan('starter');
const schoolFeatureSchemaDefinition = FEATURE_KEYS.reduce((acc, featureKey) => {
    acc[featureKey] = {
        type: Boolean,
        default: starterFeatureDefaults[featureKey] === true
    };
    return acc;
}, {});

const schoolSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'School name is required'],
        unique: true,
        trim: true
    },
    slug: {
        type: String,
        unique: true,
        lowercase: true,
        trim: true
    },
    subscription: {
        status: {
            type: String,
            enum: ['trial', 'active', 'inactive', 'suspended', 'past_due', 'cancelled', 'expired'],
            default: 'trial'
        },
        plan: {
            type: String,
            default: 'starter',
            lowercase: true,
            trim: true
        },
        stripeCustomerId: String,
        stripeSubscriptionId: String,
        trialEndsAt: Date,
        currentPeriodEnd: Date,
        cancelAtPeriodEnd: {
            type: Boolean,
            default: false
        }
    },
    settings: {
        currentAcademicYear: {
            type: String,
            default: () => inferAcademicYear(),
            validate: {
                validator: (value) => isValidAcademicYear(value),
                message: 'Academic year must be in YYYY-YYYY format (consecutive years)'
            }
        },
        currentSemester: {
            type: Number,
            enum: [1, 2],
            default: null
        },
        academicYearStartMonth: {
            type: Number,
            min: 1,
            max: 12,
            default: 8
        },
        academicYearAccess: {
            allowHistoricalAccess: {
                type: Boolean,
                default: false
            }
        },
        academicYearStartDate: {
            type: Date
        },
        academicYearEndDate: {
            type: Date
        },
        academicYearDateOverrides: {
            type: Map,
            of: new mongoose.Schema({
                startDate: { type: Date },
                endDate: { type: Date }
            }, { _id: false }),
            default: () => ({})
        },
        // Past years an admin has locked. Their records refuse changes.
        closedAcademicYears: {
            type: [new mongoose.Schema({
                academicYear: { type: String, required: true },
                startDate: { type: Date, required: true },
                endDate: { type: Date, required: true },
                closedAt: { type: Date, required: true },
                closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
                clearingStartedAt: { type: Date, default: null },
                clearedAt: { type: Date, default: null }
            }, { _id: false })],
            default: []
        },
        reopenedAcademicYears: {
            type: [new mongoose.Schema({
                academicYear: { type: String, required: true },
                reason: { type: String, required: true, maxlength: 500 },
                reopenedAt: { type: Date, required: true },
                reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
            }, { _id: false })],
            default: []
        },
        maxStudents: {
            type: Number,
            default: 50
        },
        branding: {
            logoUrl: String,
            primaryColor: {
                type: String,
                default: '#3b82f6'
            },
            secondaryColor: {
                type: String,
                default: '#1e40af'
            }
        },
        communication: {
            aiEmailDraftEnabled: {
                type: Boolean,
                default: true
            }
        },
        liveLessonHtmlReview: {
            aiReviewEnabled: {
                type: Boolean,
                default: false
            }
        },
        // What a child, a family and a printed sheet may read of a writing
        // rubric: verdict words only, words plus the number, or numbers only.
        // One setting drives the student view, the email and the print sheet.
        writingFeedback: {
            marksMode: {
                type: String,
                enum: ['words', 'words_numbers', 'numbers'],
                default: 'words'
            }
        },
        // An admin turns suggested live-lesson marks on or off for the whole school; a teacher can
        // only ever see a suggestion, never a saved mark, until they approve it themselves.
        liveLessonMarkDrafting: {
            aiDraftEnabled: {
                type: Boolean,
                default: false
            }
        },
        // An admin turns the AI lesson builder on for the school. The platform
        // switch must also be on; either one off hides the wizard with a reason.
        liveLessonAiBuilder: {
            enabled: {
                type: Boolean,
                default: false
            }
        },
        newsletter: {
            frequency: {
                type: String,
                enum: ['weekly', 'biweekly', 'monthly'],
                default: 'weekly'
            },
            aiMinWords: { type: Number, default: 100, min: 30, max: 500 },
            aiMaxWords: { type: Number, default: 120, min: 50, max: 600 },
            departmentOverrides: [{
                department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
                frequency: { type: String, enum: ['weekly', 'biweekly', 'monthly'] },
                aiMinWords: { type: Number, min: 30, max: 500 },
                aiMaxWords: { type: Number, min: 50, max: 600 },
            }]
        },
        notifications: {
            studentNotifications: {
                onAssignmentPosted: { type: Boolean, default: true },
                onAssignmentGraded: { type: Boolean, default: true },
                onTaskAssigned: { type: Boolean, default: true },
            },
            parentNotifications: {
                onTaskAssigned: { type: Boolean, default: true },
            }
        },
        mapTestPrep: {
            enabled: { type: Boolean, default: false },
            teacherPdfUploadEnabled: { type: Boolean, default: true },
            requireExtractionReview: { type: Boolean, default: true },
            requireQuestionApproval: { type: Boolean, default: true },
            allowTeacherAiGrading: { type: Boolean, default: true },
            defaultQuestionCount: { type: Number, min: 1, max: 50, default: 10 },
            maxQuestionCount: { type: Number, min: 1, max: 100, default: 50 },
            maxPdfSizeMb: { type: Number, min: 1, max: 50, default: 15 },
            showPercentilesToStudents: { type: Boolean, default: false },
            retentionDays: { type: Number, min: 30, max: 3650, default: 730 }
        },
        curriculum: {
            enabled: {
                type: Boolean,
                default: true
            },
            ai: {
                enabled: {
                    type: Boolean,
                    default: true
                },
                allowFileImport: {
                    type: Boolean,
                    default: true
                },
                allowGoogleDocsImport: {
                    type: Boolean,
                    default: true
                },
                maxFileSizeMb: {
                    type: Number,
                    min: 1,
                    max: 50,
                    default: 10
                },
                allowedMimeTypes: [{
                    type: String,
                    trim: true
                }]
            },
            defaultAcademicYear: {
                type: String,
                default: ''
            },
            weekStartDay: {
                type: String,
                enum: ['monday', 'sunday', 'saturday'],
                default: 'monday'
            },
            approvalFlow: {
                type: String,
                enum: ['draft_review_publish', 'draft_publish'],
                default: 'draft_review_publish'
            },
            exports: {
                allowPdf: {
                    type: Boolean,
                    default: true
                },
                allowCsv: {
                    type: Boolean,
                    default: true
                },
                allowHtml: {
                    type: Boolean,
                    default: true
                }
            },
            mapStructure: {
                periodType: {
                    type: String,
                    enum: ['term', 'quarter', 'semester', 'custom'],
                    default: 'term'
                },
                granularity: {
                    type: String,
                    enum: ['term_only', 'unit', 'week', 'unit_week', 'strand_unit'],
                    default: 'unit_week'
                },
                allowCustomPeriods: {
                    type: Boolean,
                    default: true
                }
            },
            terminology: {
                period: {
                    type: String,
                    trim: true,
                    default: 'Term'
                },
                section: {
                    type: String,
                    trim: true,
                    default: 'Unit'
                },
                item: {
                    type: String,
                    trim: true,
                    default: 'Week'
                },
                standards: {
                    type: String,
                    trim: true,
                    default: 'Standards'
                },
                performanceTask: {
                    type: String,
                    trim: true,
                    default: 'Performance Task'
                }
            },
            workflow: {
                reviewEnabled: {
                    type: Boolean,
                    default: true
                },
                approvalRequired: {
                    type: Boolean,
                    default: true
                },
                allowDirectPublishWhenApprovalDisabled: {
                    type: Boolean,
                    default: true
                }
            },
            termTemplates: [{
                name: {
                    type: String,
                    trim: true
                },
                startWeek: {
                    type: Number,
                    min: 1,
                    max: 53
                },
                endWeek: {
                    type: Number,
                    min: 1,
                    max: 53
                }
            }],
            validation: {
                requireMapTitle: {
                    type: Boolean,
                    default: true
                },
                requireAtLeastOneUnit: {
                    type: Boolean,
                    default: true
                },
                maxUnitsPerMap: {
                    type: Number,
                    default: 24,
                    min: 1,
                    max: 100
                }
            },
            templates: [{
                key: {
                    type: String,
                    trim: true
                },
                name: {
                    type: String,
                    trim: true
                },
                isDefault: {
                    type: Boolean,
                    default: false
                },
                structure: {
                    periodLabel: { type: String, trim: true },
                    sectionLabel: { type: String, trim: true },
                    itemLabel: { type: String, trim: true },
                    granularity: { type: String, trim: true },
                    allowSectionDateRanges: { type: Boolean, default: true },
                    allowItemDateRanges: { type: Boolean, default: true }
                },
                labels: {
                    period: { type: String, trim: true },
                    section: { type: String, trim: true },
                    item: { type: String, trim: true },
                    standards: { type: String, trim: true },
                    skills: { type: String, trim: true },
                    learningObjectives: { type: String, trim: true },
                    performanceTask: { type: String, trim: true },
                    essentialQuestions: { type: String, trim: true },
                    activities: { type: String, trim: true },
                    notes: { type: String, trim: true }
                },
                fields: [{
                    key: { type: String, trim: true },
                    label: { type: String, trim: true },
                    type: { type: String, trim: true },
                    enabled: { type: Boolean, default: true },
                    required: { type: Boolean, default: false }
                }],
                requiredFields: [{ type: String, trim: true }],
                workflow: {
                    reviewEnabled: { type: Boolean, default: true },
                    approvalRequired: { type: Boolean, default: true },
                    autoAssignReviewers: { type: Boolean, default: true }
                },
                export: {
                    includeSchoolHeader: { type: Boolean, default: true },
                    includeStatusTimeline: { type: Boolean, default: true },
                    preferredColumns: [{ type: String, trim: true }]
                }
            }],
            activeTemplateKey: {
                type: String,
                trim: true,
                default: DEFAULT_CURRICULUM_TEMPLATE_KEY
            },
            exportPreferences: {
                preferredColumns: [{ type: String, trim: true }],
                includeReviewerNotes: { type: Boolean, default: true },
                includeAuditTrail: { type: Boolean, default: true }
            }
        },
        attendanceReminders: {
            enabled: {
                type: Boolean,
                default: DEFAULT_ATTENDANCE_REMINDER_ENABLED
            },
            delayMinutes: {
                type: Number,
                default: DEFAULT_ATTENDANCE_REMINDER_DELAY_MINUTES,
                min: MIN_ATTENDANCE_REMINDER_DELAY_MINUTES,
                max: MAX_ATTENDANCE_REMINDER_DELAY_MINUTES
            }
        },
        timetableImport: {
            // Used to auto-derive teacher emails (first.last@domain) during timetable CSV import when the email column is blank
            teacherEmailDomain: {
                type: String,
                trim: true,
                lowercase: true
            }
        },
        academicIntelligence: {
            thresholds: {
                objectiveWeakThreshold: {
                    type: Number,
                    default: 70
                },
                repeatedWeakCount: {
                    type: Number,
                    default: 2
                },
                repeatedWeakWindowDays: {
                    type: Number,
                    default: 30
                },
                classWideWeakThreshold: {
                    type: Number,
                    default: 40
                }
            },
            overrides: [{
                class: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'Class',
                    default: null
                },
                subject: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'Subject',
                    default: null
                },
                thresholds: {
                    objectiveWeakThreshold: { type: Number, default: 70 },
                    repeatedWeakCount: { type: Number, default: 2 },
                    repeatedWeakWindowDays: { type: Number, default: 30 },
                    classWideWeakThreshold: { type: Number, default: 40 }
                }
            }]
        },
        academicExcellence: {
            reteach: {
                wholeClassPercent: { type: Number, default: 50, min: 1, max: 100 },
                wholeClassMinAssessedPercent: { type: Number, default: 50, min: 1, max: 100 },
                wholeClassMinStudents: { type: Number, default: 3, min: 1, max: 50 },
                individualMaxStudents: { type: Number, default: 3, min: 1, max: 50 }
            },
            evidence: {
                // D1: each type stores how it counts — year_level,
                // teaching_only or off. Legacy booleans are mapped on read by
                // normalizeEvidenceTypeMode, so old documents keep working.
                assignmentTypes: {
                    quiz: { type: String, default: 'year_level' },
                    test: { type: String, default: 'year_level' },
                    homework: { type: String, default: 'teaching_only' },
                    classwork: { type: String, default: 'teaching_only' },
                    project: { type: String, default: 'teaching_only' }
                },
                liveLessons: {
                    type: String,
                    enum: ['off', 'teaching_only', 'full'],
                    default: 'teaching_only'
                },
                readingLessons: { type: Boolean, default: true },
                gradebookMarks: { type: Boolean, default: false }
            },
            assessmentPolicy: {
                levelCount: { type: Number, default: 4, min: 3, max: 5 },
                meetsPercent: { type: Number, default: 80, min: 70, max: 90 },
                developingPercent: { type: Number, default: 50, min: 40, max: 60 },
                sufficiency: {
                    instructionalMinPoints: { type: Number, default: 3, min: 1, max: 6 },
                    reportedMinPoints: { type: Number, default: 6, min: 4, max: 20 },
                    reportedMinOccasions: { type: Number, default: 2, min: 1, max: 4 }
                },
                aggregation: {
                    type: String,
                    enum: ['latest', 'decaying_average', 'median_last_3'],
                    default: 'latest'
                },
                latestWeight: { type: Number, default: 0.65, min: 0.5, max: 0.8 },
                consistencyLevelJump: { type: Number, default: 2, min: 1, max: 4 },
                reassessment: {
                    maxPerStandard: { type: Number, default: 2, min: 0, max: 10 },
                    scoring: {
                        type: String,
                        enum: ['latest', 'highest_of_last_two'],
                        default: 'latest'
                    },
                    correctiveRequired: { type: Boolean, default: true }
                }
            },
            assessmentPolicyHistory: [{
                at: { type: Date, default: null },
                by: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'User',
                    default: null
                },
                changes: [{
                    path: { type: String, trim: true },
                    from: { type: mongoose.Schema.Types.Mixed },
                    to: { type: mongoose.Schema.Types.Mixed }
                }]
            }],
            // Teaching status settings from the Dec 2026 plan (basic,
            // advanced, grade/subject overrides). Normalised on read and save
            // by utils/teachingStatusSettings.js.
            teachingStatus: { type: mongoose.Schema.Types.Mixed, default: undefined }
        },
        admissionsPromotion: {
            type: mongoose.Schema.Types.Mixed,
            default: () => createDefaultAdmissionsPromotionSettings()
        },
        standardsGradebook: {
            scoringMode: {
                type: String,
                enum: ['average', 'latest', 'highest'],
                default: 'average',
            },
        },
        studentGroupingReports: {
            showSummaryMetrics: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showSummaryMetrics
            },
            showHeatmapTable: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showHeatmapTable
            },
            showTopNeedIntervention: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showTopNeedIntervention
            },
            showTopStrongStandards: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showTopStrongStandards
            },
            showStudentTable: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showStudentTable
            },
            showSuggestedActivities: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showSuggestedActivities
            },
            showNotStartedStudents: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showNotStartedStudents
            },
            showTrendColumn: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showTrendColumn
            },
            showAttemptsColumn: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showAttemptsColumn
            },
            showOverrideColumn: {
                type: Boolean,
                default: DEFAULT_STUDENT_GROUPING_REPORT_SETTINGS.showOverrideColumn
            }
        },
        features: {
            ...schoolFeatureSchemaDefinition
        },
        learningGames: {
            mode: {
                type: String,
                enum: ['all', 'selected'],
                default: 'all'
            },
            slugs: {
                type: [String],
                default: []
            }
        }
    },
    // AI Report settings
    // One zone per school: report periods and attendance days are boundary
    // questions, so they follow the school's clock, not the server's.
    timezone: {
        type: String,
        trim: true,
        default: null
    },
    reportSettings: {
        defaultLanguage: {
            type: String,
            enum: ['english', 'arabic', 'bilingual'],
            default: 'english'
        },
        sbrStandardDisplayMode: {
            type: String,
            enum: ['code_name', 'code_definition', 'code_name_definition'],
            default: 'code_definition'
        },
        allowedReportTypes: {
            type: [String],
            enum: ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'],
            default: ['weekly', 'monthly', 'quarterly', 'yearly']
        },
        emailTemplates: {
            english: String,
            arabic: String,
            bilingual: String
        },
        tokenLimits: {
            monthlyPerTeacher: { type: Number, default: 10000 },
            yearlyPerSchool: { type: Number, default: 100000 },
            warningThreshold: { type: Number, default: 0.8 }
        }
    },
    contact: {
        adminName: {
            type: String,
            required: true
        },
        adminEmail: {
            type: String,
            required: true,
            lowercase: true
        },
        phone: String,
        address: {
            street: String,
            city: String,
            state: String,
            zipCode: String,
            country: {
                type: String,
                default: 'South Africa'
            }
        }
    },
    usageStats: {
        currentStudentCount: {
            type: Number,
            default: 0
        },
        lastBilledAmount: Number,
        lastInvoiceDate: Date
    },
    isActive: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Indexes for performance
schoolSchema.index({ 'subscription.status': 1 });
schoolSchema.index({ createdAt: -1 });

// Auto-generate slug from school name
schoolSchema.pre('save', function(next) {
    this.settings = this.settings || {};
    this.settings.curriculum = normalizeCurriculumSettings(this.settings.curriculum || createDefaultCurriculumSettings());
    this.settings.academicIntelligence = normalizeAcademicIntelligenceSettings(this.settings.academicIntelligence || {});
    this.settings.academicExcellence = normalizeAcademicExcellenceSettings(this.settings.academicExcellence || {});
    this.settings.admissionsPromotion = normalizeAdmissionsPromotionSettings(
        this.settings.admissionsPromotion || createDefaultAdmissionsPromotionSettings()
    );
    if (!this.settings.curriculum.activeTemplateKey) {
        this.settings.curriculum.activeTemplateKey = this.settings.curriculum.templates[0]?.key || DEFAULT_CURRICULUM_TEMPLATE_KEY;
    }

    if (this.isModified('name') && !this.slug) {
        this.slug = this.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }
    next();
});

// Virtual for checking if trial is active
schoolSchema.virtual('isTrialActive').get(function() {
    return this.subscription.status === 'trial' && 
           this.subscription.trialEndsAt > new Date();
});

// Virtual for checking if subscription is active
schoolSchema.virtual('isActiveSubscription').get(function() {
    return this.subscription.status === 'active' || this.isTrialActive;
});

const School = mongoose.model('School', schoolSchema);
export default School;
