// Load environment variables FIRST - before any other imports
import dotenv from "dotenv";
dotenv.config();
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import mongoSanitize from "express-mongo-sanitize";
import hpp from "hpp";
import compression from "compression";
import { createServer } from "http";
import connectDB from "./config/db.js";
import { validateEnvironment } from "./config/validateEnv.js";
import { parseBooleanEnv } from "./config/booleanEnv.js";
import errorHandler, { notFound } from "./middleware/errorHandler.js";
import correlationId from "./middleware/correlationId.js";
import aiTokenBudgetGuard from "./middleware/aiTokenBudgetGuard.js";
import paginationMiddleware from "./middleware/pagination.js";
import { connectAi } from "./utils/connectAi.js";
import logger from "./utils/logger.js";
import { reportJobError } from "./utils/jobError.js";

import {
  authRoutes,
  studentRoutes,
  teacherRoutes,
  classRoutes,
  subjectRoutes,
  gradeRoutes,
  notificationRoutes,
  gmailAuthRoutes,
  reportRoutes,
  standardRoutes,
  standardAssignmentRoutes,
  mapPrepRoutes,
  mapPracticeRoutes,
  practiceRoutes,
} from "./routes/index.js";
import emailRoutes from "./routes/emailRoutes.js";
import schoolRoutes from "./routes/schoolRoutes.js";
import publicRoutes from "./routes/publicRoutes.js";
import landingRoutes from "./routes/landingRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import studentBehaviorRoutes from "./routes/studentBehaviorRoutes.js";
import behaviorRoutes from "./routes/behaviorRoutes.js";
import teacherBehaviorRoutes from "./routes/teacherBehaviorRoutes.js";
import scheduleRoutes from "./routes/scheduleRoutes.js";
import scheduleRoutesEnhanced from "./routes/scheduleRoutesEnhanced.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import attendanceTakingReminderRoutes from "./routes/attendanceTakingReminderRoutes.js";
import lessonPlanRoutes from "./routes/lessonPlanRoutes.js";
import schoolCalendarRoutes from "./routes/schoolCalendarRoutes.js";
import timetableRoutes from "./routes/timetableRoutes.js";
import roomRoutes from "./routes/roomRoutes.js";
import importRoutes from "./routes/importRoutes.js";
import spellingRoutes from "./routes/spellingRoutes.js";
import vocabularyRoutes from "./routes/vocabularyRoutes.js";
import advancedReportRoutes from "./routes/advancedReportRoutes.js";
import { registerApiDocsRoute } from "./routes/apiDocsRoute.js";
import newsletterRoutes from "./routes/newsletterRoutes.js";
import newsletterTemplateRoutes from "./routes/newsletterTemplateRoutes.js";
import revisionRoutes from "./routes/revisionRoutes.js";
import readingRoutes from "./routes/readingRoutes.js";
import writingRoutes from "./routes/writingRoutes.js";
import inboxAssistantRoutes from "./routes/inboxAssistantRoutes.js";
import tutorRoutes from "./routes/tutorRoutes.js";
import aiCreditRoutes from "./routes/aiCreditRoutes.js";
import platformAiCreditRoutes from "./routes/platformAiCreditRoutes.js";
import platformDashboardRoutes from "./routes/platformDashboardRoutes.js";
import departmentRoutes from "./routes/departmentRoutes.js";
import attendanceRequestTypeRoutes from "./routes/attendanceRequestTypeRoutes.js";
import attendanceRequestRoutes from "./routes/attendanceRequestRoutes.js";
import substitutionRoutes from "./routes/substitutionRoutes.js";
import lessonPlanCriteriaRoutes from "./routes/lessonPlanCriteriaRoutes.js";
import apiDocsRoutes from "./routes/apiDocsRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import interventionRoutes from "./routes/interventionRoutes.js";
import parentRoutes from "./routes/parentRoutes.js";
import assessmentRoutes from "./routes/assessmentRoutes.js";
import messageRoutes from "./routes/messageRoutes.js";
import deviceRoutes from "./routes/deviceRoutes.js";
import homeworkRoutes from "./routes/homeworkRoutes.js";
import assignmentRoutes from "./routes/assignmentRoutes.js";
import assignmentTypeRoutes from "./routes/assignmentTypeRoutes.js";
import gradingScaleRoutes from "./routes/gradingScaleRoutes.js";
import gradebookConfigRoutes from "./routes/gradebookConfigRoutes.js";
import gradebookColumnRoutes from "./routes/gradebookColumnRoutes.js";
import exportProfileRoutes from "./routes/exportProfileRoutes.js";
import gradebookExportRoutes from "./routes/gradebookExportRoutes.js";
import formulaRoutes from "./routes/formulaRoutes.js";
import reportCardRoutes from "./routes/reportCardRoutes.js";
import templateRoutes from "./routes/templateRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import parentGradebookRoutes from "./routes/parentGradebookRoutes.js";
import calendarRoutes from "./routes/calendarRoutes.js";
import communicationEmailRoutes from "./routes/communicationEmailRoutes.js";
import curriculumMapRoutes from "./routes/curriculumMapRoutes.js";
import curriculumLoopRoutes from "./routes/curriculumLoopRoutes.js";
import curriculumSettingsRoutes from "./routes/curriculumSettingsRoutes.js";
import academicExcellenceRoutes from "./routes/academicExcellenceRoutes.js";
import sbrRoutes from "./routes/sbrRoutes.js";
import reteachTaskRoutes from "./routes/reteachTaskRoutes.js";
import studentGroupingRoutes from "./routes/studentGroupingRoutes.js";
import googleDriveAuthRoutes from "./routes/googleDriveAuthRoutes.js";
import googleClassroomAuthRoutes from "./routes/googleClassroomAuthRoutes.js";
import googleClassroomRoutes from "./routes/googleClassroomRoutes.js";
import googleFormsAuthRoutes from "./routes/googleFormsAuthRoutes.js";
import googleFormsRoutes from "./routes/googleFormsRoutes.js";
import liveLessonRoutes from "./routes/liveLessonRoutes.js";
import liveLessonDraftRoutes from "./routes/liveLessonDraftRoutes.js";
import classworkSelfCheckRoutes from "./routes/classworkSelfCheckRoutes.js";
import languageGameRoutes from "./routes/languageGameRoutes.js";
import learningGameRoutes from "./routes/learningGameRoutes.js";
import platformLearningGameRoutes from "./routes/platformLearningGameRoutes.js";
import financeRoutes from "./routes/financeRoutes.js";
import sessionBillingRoutes from "./routes/sessionBillingRoutes.js";
import hrRoutes from "./routes/hrRoutes.js";
import supportRoutes from "./routes/supportRoutes.js";
import supportParentRoutes from "./routes/supportParentRoutes.js";
import supportAccessRoutes from "./routes/supportAccessRoutes.js";
import supportStudentRoutes from "./routes/supportStudentRoutes.js";
import plpRoutes from "./routes/plpRoutes.js";
import standardAssessmentFeatureRoutes from "./routes/standardAssessmentRoutes.js";
import grammarTestRoutes from "./routes/grammarTestRoutes.js";
import socialStudiesUnitRoutes from "./routes/socialStudiesUnitRoutes.js";
import socialStudiesLessonRoutes from "./routes/socialStudiesLessonRoutes.js";
import socialStudiesAssignmentRoutes from "./routes/socialStudiesAssignmentRoutes.js";
import socialStudiesSubmissionRoutes from "./routes/socialStudiesSubmissionRoutes.js";
import systemStorageRoutes from "./routes/systemStorageRoutes.js";
import { ensureCurrentWeekIssuesForAllClasses } from "./services/newsletterScheduler.js";
import { expireStaleSubstitutionRequests } from "./services/substitutionExpiryService.js";
import { runReviewSchedulerJob } from "./jobs/reviewSchedulerJob.js";
import { runSubscriptionLifecycleJob } from "./jobs/subscriptionLifecycleJob.js";
import { runBehaviorStatusJob } from "./jobs/behaviorStatusJob.js";
import { releaseStaleBuilderHolds } from "./jobs/builderCreditHoldJob.js";
import { runSupportReminderSweep } from "./jobs/supportReminderJob.js";
import { runWritingFeedbackEmailRetry } from "./jobs/writingFeedbackEmailRetryJob.js";
import { runReadingTranscriptPurgeJob } from "./jobs/readingTranscriptPurgeJob.js";
import { runHomeworkTranscriptPurgeJob } from "./jobs/homeworkTranscriptPurgeJob.js";
import { runInboxAssistantJob } from "./jobs/inboxAssistantJob.js";
import { runInboxNewsletterAutoReplyJob } from "./jobs/inboxNewsletterAutoReplyJob.js";
import { runInboxHomeworkAutoReplyJob } from "./jobs/inboxHomeworkAutoReplyJob.js";
import { runInboxAutoScanJob } from "./jobs/inboxAutoScanJob.js";
import { processDueScheduledCommunicationEmails } from "./services/communicationEmailSchedulerService.js";
import { processDueSpellingEmails } from "./services/spellingEmailService.js";
import { scheduleDueSpellingRetestQuizzes } from "./services/spellingRetestQuizSchedulerService.js";
import { activateDueScheduledSpellingSessions } from "./services/spellingSessionService.js";
import { processAttendanceRemindersForEnabledSchools } from "./controllers/attendanceReminderController.js";
import { runCurriculumImportJobCycle } from "./jobs/curriculumAiImportJobRunner.js";
import { REALTIME_UPGRADE_PATH, initRealtimeGateway } from "./realtime/realtimeGateway.js";
import { LIVE_LESSONS_UPGRADE_PATH, initLiveLessonsGateway } from "./realtime/liveLessonsGateway.js";
import { installUpgradeFallback } from "./realtime/socketSafety.js";
import { validateTenantIsolation } from "./utils/validateTenantIsolation.js";
import { allowedOrigins, isAllowedRequestOrigin } from "./utils/requestOrigins.js";
import { allowedRequestHeaders } from "./config/corsHeaders.js";
// Validate environment variables
validateEnvironment();
// Connect to database
await connectDB();
const app = express();
app.set("trust proxy", 1); // Render single-proxy; update if adding Cloudflare
// CORS configuration — BE-007: origins from env var. The live-lessons websocket
// upgrade guard imports the same list so the two can never drift apart.

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedRequestOrigin(origin)) {
        callback(null, true);
      } else {
        logger.warn("cors_origin_blocked", {
          origin,
          allowedOrigins,
        });
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    // The public landing form reads the rate-limit delay to tell a visitor
    // when sending again becomes eligible. Cross-origin scripts only see
    // non-safelisted response headers when the server exposes them.
    exposedHeaders: ["Retry-After", "X-Support-Token"],
    allowedHeaders: allowedRequestHeaders,
  }),
);

// HTTPS enforcement in production behind a reverse proxy (Render/Heroku/etc.)
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    // Never redirect preflight OPTIONS requests — let CORS middleware handle them
    if (req.method === 'OPTIONS') return next();
    if (req.headers['x-forwarded-proto'] !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

// BE-030: Correlation ID for request tracing
app.use(correlationId);

// Security middleware — BE-005: explicit CSP directives
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", process.env.CLIENT_URL, "https://generativelanguage.googleapis.com"].filter(Boolean),
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      }
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(mongoSanitize());
app.use(hpp());

// Compression middleware for gzip responses
app.use(compression());

// Rate limiting
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many attempts, please try again later",
  },
});

const isProduction = process.env.NODE_ENV === "production";

// BE-034: Key generator for per-user rate limiting (falls back to IP for unauthenticated requests)
const userKeyGenerator = (req) => {
  if (req.user?._id) return `user_${req.user._id}`;
  return ipKeyGenerator(req.ip);
};

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProduction ? 1000 : 10000,
  keyGenerator: userKeyGenerator,
  // Exempt spelling endpoints to prevent school NAT/Wi-Fi connection drops during class tests
  skip: (req) => req.originalUrl?.includes('/api/spelling'),
  message: {
    success: false,
    message: "Too many requests, please try again later",
  },
});
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: userKeyGenerator,
  message: {
    success: false,
    message: "Too many AI requests, please try again later",
  },
});

// Body parser — BE-032: reduced default limit
app.use("/api/live", express.json({ limit: "3mb" }));
// SkillPath CSV imports carry up to 5 MiB of text inside JSON; must parse
// before the 1mb global parser below or the body is rejected early.
app.use("/api/language-games/import", express.json({ limit: "8mb" }));
app.use("/api/learning-games/admin/upload", express.text({ type: ["text/html", "text/plain", "application/octet-stream"], limit: "6mb" }));
// Curriculum CSV imports send up to 1 MiB of CSV text inside JSON.
app.use("/api/curriculum-maps/:mapId/import/csv", express.json({ limit: "3mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
// Strip MongoDB operators ($...) from the parsed body. The query string was
// cleaned earlier, but req.body is only filled by the parsers above, so it
// needs its own pass. Dotted keys stay allowed in bodies because standard
// codes such as "RL.5.1" are used as object keys there.
app.use((req, res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = mongoSanitize.sanitize(req.body, { allowDots: true });
  }
  next();
});

// BE-021: Global pagination defaults for list endpoints
app.use("/api", paginationMiddleware);

// Ignore favicon requests
app.get("/favicon.ico", (req, res) => res.status(204).end());

// Health check routes
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Platform API is running",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    commit: (process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || null,
  });
});

// Readiness: MongoDB must be connected for the app to serve traffic
app.get("/api/health/ready", async (req, res) => {
  const mongoose = (await import("mongoose")).default;
  const state = mongoose.connection.readyState;
  const connected = state === 1;
  const checks = {
    mongodb: state === 1 ? "connected" : state === 2 ? "connecting" : "disconnected",
  };

  // BE-031: check external dependencies
  checks.aiService = process.env.OPENAI_API_KEY ? 'configured' : 'missing_key';

  const allHealthy = connected && checks.aiService !== 'unavailable';
  res.status(allHealthy ? 200 : 503).json({ ready: allHealthy, checks });
});

// Apply rate limiters
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/public/register-school", authLimiter);
app.use("/api/ai", aiLimiter, aiTokenBudgetGuard);
if (isProduction) {
  app.use("/api", apiLimiter);
}

// AI test endpoint (with rate limiting)
const enableAiTestEndpoint =
  !isProduction || process.env.ENABLE_AI_TEST_ENDPOINT === "true";
if (enableAiTestEndpoint) {
  app.get("/api/ai/test", async (req, res) => {
    try {
      const prompt = req.query.prompt || "Test prompt";
      const result = await connectAi(prompt);
      res.json(result);
    } catch (error) {
      logger.error("AI test endpoint error:", error);
      res.status(500).json({ success: false, message: error.message });
    }
  });
}

// Public routes (no auth required)
app.use("/api/public", publicRoutes);
app.use("/api/landing", landingRoutes);

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/schools", schoolRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/teachers", teacherRoutes);
app.use("/api/classes", classRoutes);
app.use("/api/departments", departmentRoutes);
app.use("/api/attendance-request-types", attendanceRequestTypeRoutes);
app.use("/api/attendance-requests", attendanceRequestRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/grades", gradeRoutes);
app.use("/api/classwork-checks", classworkSelfCheckRoutes);
app.use("/api/language-games", languageGameRoutes);
app.use("/api/learning-games/admin", platformLearningGameRoutes);
app.use("/api/learning-games", learningGameRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/auth/gmail", gmailAuthRoutes);
app.use("/api/auth/google-drive", googleDriveAuthRoutes);
app.use("/api/auth/google-classroom", googleClassroomAuthRoutes);
app.use("/api/google-classroom", googleClassroomRoutes);
app.use("/api/auth/google-forms", googleFormsAuthRoutes);
app.use("/api/google-forms", googleFormsRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/reports", advancedReportRoutes);
app.use("/api/users", userRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/student-behavior", studentBehaviorRoutes);
app.use("/api/behavior", behaviorRoutes);
app.use("/api/teacher/behavior", teacherBehaviorRoutes);
app.use("/api/schedules", scheduleRoutes);
app.use("/api/schedules-enhanced", scheduleRoutesEnhanced);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/attendance-taking-reminders", attendanceTakingReminderRoutes);
app.use("/api/lessons", lessonPlanRoutes);
app.use("/api/lesson-plan-criteria", lessonPlanCriteriaRoutes);
app.use("/api/school-calendar", schoolCalendarRoutes);
app.use("/api/timetable", timetableRoutes);
app.use("/api/rooms", roomRoutes);
// BE-032: larger limit for import routes that handle CSV bulk data
app.use("/api/import", express.json({ limit: "5mb" }), importRoutes);
app.use("/api/spelling", spellingRoutes);
app.use("/api/vocabulary", vocabularyRoutes);
app.use("/api/newsletters", newsletterRoutes);
app.use("/api/newsletter-templates", newsletterTemplateRoutes);
app.use("/api/standards", standardRoutes);
app.use("/api/standard-assignments", standardAssignmentRoutes);
app.use("/api/map-test-prep", mapPrepRoutes);
app.use("/api/map-practice", mapPracticeRoutes);
app.use("/api/grammar-tests", grammarTestRoutes);
app.use("/api/standard-assessment", standardAssessmentFeatureRoutes);
app.use("/api/social-studies/units", socialStudiesUnitRoutes);
app.use("/api/social-studies/lessons", socialStudiesLessonRoutes);
app.use("/api/social-studies/assignments", socialStudiesAssignmentRoutes);
app.use("/api/social-studies/submissions", socialStudiesSubmissionRoutes);
app.use("/api/practice", practiceRoutes);
app.use("/api/revision", revisionRoutes);
app.use("/api/reading", readingRoutes);
app.use("/api/writing", writingRoutes);
app.use("/api/inbox-assistant", inboxAssistantRoutes);
app.use("/api/tutor", tutorRoutes);
app.use("/api/ai-credit", aiCreditRoutes);
app.use("/api/platform/ai-credit", platformAiCreditRoutes);
app.use("/api/platform/dashboard", platformDashboardRoutes);
app.use("/api/substitutions", substitutionRoutes);
app.use("/api/review", reviewRoutes);
app.use("/api/interventions", interventionRoutes);
app.use("/api/parent/support", supportParentRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/support-access", supportAccessRoutes);
app.use("/api/student/support", supportStudentRoutes);
app.use("/api/parent", parentRoutes);
app.use("/api/assessments", assessmentRoutes);
app.use("/api/reteach-tasks", reteachTaskRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/system/storage", systemStorageRoutes);
app.use("/api/homework", homeworkRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/assignment-types", assignmentTypeRoutes);
app.use("/api/grading-scales", gradingScaleRoutes);
app.use("/api/gradebook-config", gradebookConfigRoutes);
app.use("/api/gradebook-columns", gradebookColumnRoutes);
app.use("/api/export-profiles", exportProfileRoutes);
app.use("/api/gradebook-export", gradebookExportRoutes);
app.use("/api/gradebook-formulas", formulaRoutes);
app.use("/api/report-cards", reportCardRoutes);
app.use("/api/gradebook-templates", templateRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/parent", parentGradebookRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/communication-email", communicationEmailRoutes);
app.use("/api/curriculum-maps", curriculumMapRoutes);
app.use("/api/curriculum-loop", curriculumLoopRoutes);
app.use("/api/curriculum-settings", curriculumSettingsRoutes);
app.use("/api/academic-excellence", academicExcellenceRoutes);
app.use("/api/student-grouping", studentGroupingRoutes);
app.use("/api/sbr", sbrRoutes);
const liveLessonsEnabled = parseBooleanEnv(process.env.LIVE_LESSONS_ENABLED);
if (liveLessonsEnabled) {
  // The builder router parses multipart and JSON, so it must be mounted before
  // the CSV text-body parser that owns the rest of /api/live.
  app.use("/api/live/lesson-drafts", liveLessonDraftRoutes);
  app.use("/api/live", express.text({ type: ["text/csv", "text/plain"], limit: "22mb" }));
  app.use("/api/live", liveLessonRoutes);
}
app.use("/api/finance", financeRoutes);
app.use("/api/finance/billing", sessionBillingRoutes);
app.use("/api/hr", hrRoutes);
app.use("/api/plp", plpRoutes);
app.use("/api/docs", apiDocsRoutes);

registerApiDocsRoute(app);

// Backend-only deployment: do not build or serve frontend assets from this process.
app.get("/", (req, res) => {
  res.send("API is running...");
});

// Handle 404 errors
app.use(notFound);

// Global error handler
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 5000;

const NEWSLETTER_ISSUE_SCHEDULER_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const REVIEW_SCHEDULER_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const SUBSCRIPTION_LIFECYCLE_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const COMMUNICATION_EMAIL_SCHEDULER_INTERVAL_MS = 60 * 1000; // 1 minute
const SPELLING_EMAIL_SCHEDULER_INTERVAL_MS = 60 * 1000; // 1 minute
const ATTENDANCE_REMINDER_SCHEDULER_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const CURRICULUM_AI_IMPORT_SCHEDULER_INTERVAL_MS = 15 * 1000; // 15 seconds
const READING_TRANSCRIPT_PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const HOMEWORK_TRANSCRIPT_PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const INBOX_ASSISTANT_JOB_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

const httpServer = createServer(app);
initRealtimeGateway(httpServer);
if (liveLessonsEnabled) initLiveLessonsGateway(httpServer);
// Last upgrade listener: close any WebSocket request no gateway serves, including one whose
// address can't be read, so it never hangs open or reaches the crash handler.
installUpgradeFallback(
  httpServer,
  new Set([REALTIME_UPGRADE_PATH, ...(liveLessonsEnabled ? [LIVE_LESSONS_UPGRADE_PATH] : [])]),
);

// BE-040: Track all interval handles for graceful shutdown
const activeIntervals = [];

const server = httpServer.listen(PORT, () => {
  logger.success(`Server is running on port ${PORT}`);

  // BE-023: Validate all tenant-scoped models have isolation plugin
  validateTenantIsolation();

  let attendanceReminderJobRunning = false;
  const runAttendanceReminderScheduler = async () => {
    if (attendanceReminderJobRunning) {
      logger.warn("attendance_reminder_scheduler_skipped_overlap");
      return;
    }

    attendanceReminderJobRunning = true;
    try {
      const summary = await processAttendanceRemindersForEnabledSchools();
      if ((summary?.totals?.processed || 0) > 0 || (summary?.totals?.sent || 0) > 0 || (summary?.schoolsFailed || 0) > 0) {
        logger.info("attendance_reminder_scheduler_run", summary);
      }
    } catch (err) {
      reportJobError("attendance_reminder_scheduler_error", err);
    } finally {
      attendanceReminderJobRunning = false;
    }
  };

  setTimeout(runAttendanceReminderScheduler, 30 * 1000);
  activeIntervals.push(setInterval(runAttendanceReminderScheduler, ATTENDANCE_REMINDER_SCHEDULER_INTERVAL_MS));

  // Substitution expiry: mark stale SUBMITTED requests as EXPIRED
  if (process.env.RUN_SUBSTITUTION_EXPIRY_JOB !== "false") {
    const SUBSTITUTION_EXPIRY_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
    activeIntervals.push(setInterval(async () => {
      try {
        await expireStaleSubstitutionRequests();
      } catch (err) {
        reportJobError("Substitution expiry job", err);
      }
    }, SUBSTITUTION_EXPIRY_INTERVAL_MS));
  }

  // Optional scheduler: ensure weekly issues exist for all classes (idempotent).
  if (process.env.RUN_NEWSLETTER_ISSUE_SCHEDULER !== "false") {
    // Delay first run until after MongoDB is reliably connected.
    setTimeout(() => {
      ensureCurrentWeekIssuesForAllClasses(new Date()).catch((err) => {
        reportJobError("Newsletter issue scheduler startup", err);
      });
    }, 30 * 1000);
    activeIntervals.push(setInterval(async () => {
      try {
        await ensureCurrentWeekIssuesForAllClasses(new Date());
      } catch (err) {
        reportJobError("Newsletter issue scheduler", err);
      }
    }, NEWSLETTER_ISSUE_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_REVIEW_SCHEDULER_JOB !== "false") {
    // Delay first run until after MongoDB is reliably connected.
    setTimeout(() => {
      runReviewSchedulerJob().catch((err) => {
        reportJobError("Review scheduler startup", err);
      });
    }, 30 * 1000);

    activeIntervals.push(setInterval(async () => {
      try {
        await runReviewSchedulerJob();
      } catch (err) {
        reportJobError("Review scheduler job", err);
      }
      }, REVIEW_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_SUBSCRIPTION_LIFECYCLE_JOB !== "false") {
    const runLifecycle = async () => {
      try {
        const summary = await runSubscriptionLifecycleJob();
        if ((summary?.statusTransitions || 0) > 0 || (summary?.notificationsCreated || 0) > 0 || (summary?.errors?.length || 0) > 0) {
          logger.info("subscription_lifecycle_job_run", summary);
        }
      } catch (err) {
        reportJobError("Subscription lifecycle job", err);
      }
    };

    setTimeout(runLifecycle, 60 * 1000);
    activeIntervals.push(setInterval(runLifecycle, SUBSCRIPTION_LIFECYCLE_INTERVAL_MS));
  }

  // Behavior & Consequence: flag overdue consequence work and age pending
  // approvals. Schools with the module switched off are never touched, and the
  // job only moves statuses - it cannot release or send anything.
  if (process.env.RUN_BEHAVIOR_STATUS_JOB !== "false") {
    const BEHAVIOR_STATUS_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
    const runBehaviorSweep = async () => {
      try {
        const summary = await runBehaviorStatusJob();
        if ((summary?.overdueMarked || 0) > 0 || (summary?.escalated || 0) > 0 || (summary?.errors?.length || 0) > 0) {
          logger.info("behavior_status_job_run", summary);
        }
      } catch (err) {
        reportJobError("Behavior status job", err);
      }
    };

    setTimeout(runBehaviorSweep, 60 * 1000);
    activeIntervals.push(setInterval(runBehaviorSweep, BEHAVIOR_STATUS_INTERVAL_MS));
  }

  // AI lesson builder: a request that died mid-run leaves its admission hold.
  // Settle what it used, capped, and release the rest.
  if (process.env.RUN_BUILDER_HOLD_SWEEP !== "false") {
    const BUILDER_HOLD_SWEEP_INTERVAL_MS = 15 * 60 * 1000;
    const runBuilderHoldSweep = async () => {
      try {
        const summary = await releaseStaleBuilderHolds();
        if ((summary?.scanned || 0) > 0) {
          logger.info("builder_credit_hold_sweep", summary);
        }
      } catch (err) {
        reportJobError("Builder credit hold sweep", err);
      }
    };

    setTimeout(runBuilderHoldSweep, 60 * 1000);
    activeIntervals.push(setInterval(runBuilderHoldSweep, BUILDER_HOLD_SWEEP_INTERVAL_MS));
  }

  // Student support reminders: at most two nudges per unanswered survey, then a
  // staff note. Only schools that switched support on are touched.
  if (process.env.RUN_SUPPORT_REMINDER_JOB !== "false") {
    const SUPPORT_REMINDER_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
    let supportReminderRunning = false;
    const runSupportReminders = async () => {
      if (supportReminderRunning) return;
      supportReminderRunning = true;
      try {
        const summary = await runSupportReminderSweep();
        if ((summary?.sent || 0) > 0 || (summary?.failed || 0) > 0 || (summary?.escalated || 0) > 0) {
          logger.info("support_reminder_sweep", summary);
        }
      } finally {
        supportReminderRunning = false;
      }
    };
    setTimeout(runSupportReminders, 2 * 60 * 1000);
    activeIntervals.push(setInterval(runSupportReminders, SUPPORT_REMINDER_INTERVAL_MS));
  }

  // Writing feedback email: publish returns before the family mail is sent, so
  // a failed or interrupted send is retried here (max three attempts) instead of
  // staying invisible behind a "published" state.
  if (process.env.RUN_WRITING_EMAIL_RETRY_JOB !== "false") {
    const WRITING_EMAIL_RETRY_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
    let writingEmailRetryRunning = false;
    const runWritingEmailRetry = async () => {
      if (writingEmailRetryRunning) return;
      writingEmailRetryRunning = true;
      try {
        const summary = await runWritingFeedbackEmailRetry();
        if ((summary?.retried || 0) > 0) logger.info("writing_feedback_email_retry", summary);
      } catch (err) {
        reportJobError("Writing feedback email retry job", err);
      } finally {
        writingEmailRetryRunning = false;
      }
    };
    setTimeout(runWritingEmailRetry, 5 * 60 * 1000);
    activeIntervals.push(setInterval(runWritingEmailRetry, WRITING_EMAIL_RETRY_INTERVAL_MS));
  }

  if (process.env.RUN_COMMUNICATION_EMAIL_SCHEDULER !== "false") {
    const runCommunicationEmailScheduler = async () => {
      try {
        const result = await processDueScheduledCommunicationEmails();
        if ((result?.claimed || 0) > 0) {
          logger.info("Communication email scheduler run", result);
        }
      } catch (err) {
        reportJobError("Communication email scheduler", err);
      }
    };
    setTimeout(runCommunicationEmailScheduler, 30 * 1000);
    activeIntervals.push(setInterval(runCommunicationEmailScheduler, COMMUNICATION_EMAIL_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_SPELLING_EMAIL_SCHEDULER !== "false") {
    let spellingEmailJobRunning = false;
    const runSpellingEmailScheduler = async () => {
      if (spellingEmailJobRunning) return;
      spellingEmailJobRunning = true;
      try {
        const result = await processDueSpellingEmails();
        if ((result?.claimed || 0) > 0 || (result?.failed || 0) > 0) {
          logger.info("Spelling email scheduler run", result);
        }
      } catch (err) {
        reportJobError("Spelling email scheduler", err);
      } finally {
        spellingEmailJobRunning = false;
      }
    };
    setTimeout(runSpellingEmailScheduler, 5 * 1000);
    activeIntervals.push(setInterval(runSpellingEmailScheduler, SPELLING_EMAIL_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_SPELLING_RETEST_SCHEDULER !== "false") {
    let spellingRetestJobRunning = false;
    const runSpellingRetestScheduler = async () => {
      if (spellingRetestJobRunning) return;
      spellingRetestJobRunning = true;
      try {
        const result = await scheduleDueSpellingRetestQuizzes();
        if ((result?.quizzesScheduled || 0) > 0) {
          logger.info("Spelling retest quiz scheduler run", result);
        }
      } catch (err) {
        reportJobError("Spelling retest quiz scheduler", err);
      } finally {
        spellingRetestJobRunning = false;
      }
    };
    setTimeout(runSpellingRetestScheduler, 5 * 1000);
    activeIntervals.push(setInterval(runSpellingRetestScheduler, SPELLING_EMAIL_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_SPELLING_SESSION_SCHEDULER !== "false") {
    let spellingSessionJobRunning = false;
    const runSpellingSessionScheduler = async () => {
      if (spellingSessionJobRunning) return;
      spellingSessionJobRunning = true;
      try {
        const result = await activateDueScheduledSpellingSessions();
        if ((result?.sessionsActivated || 0) > 0) {
          logger.info("Scheduled spelling assessments activated", result);
        }
      } catch (err) {
        reportJobError("Scheduled spelling assessment activation", err);
      } finally {
        spellingSessionJobRunning = false;
      }
    };
    setTimeout(runSpellingSessionScheduler, 5 * 1000);
    activeIntervals.push(setInterval(runSpellingSessionScheduler, SPELLING_EMAIL_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_CURRICULUM_AI_IMPORT_RUNNER !== "false") {
    // One AI import at a time in this process: a burst of uploads must not
    // start a new AI import every 15 seconds while earlier ones still run.
    let curriculumImportRunning = false;
    const runCurriculumImportScheduler = async () => {
      if (curriculumImportRunning) return;
      curriculumImportRunning = true;
      try {
        await runCurriculumImportJobCycle();
      } catch (err) {
        reportJobError("Curriculum AI import scheduler", err);
      } finally {
        curriculumImportRunning = false;
      }
    };
    setTimeout(runCurriculumImportScheduler, 15 * 1000);
    activeIntervals.push(setInterval(runCurriculumImportScheduler, CURRICULUM_AI_IMPORT_SCHEDULER_INTERVAL_MS));
  }

  if (process.env.RUN_READING_TRANSCRIPT_PURGE_JOB !== "false") {
    const runReadingTranscriptPurge = async () => {
      try {
        await runReadingTranscriptPurgeJob();
      } catch (err) {
        reportJobError("Reading transcript purge job", err);
      }
    };
    // First run 5 minutes after startup, then every 24 hours.
    setTimeout(runReadingTranscriptPurge, 5 * 60 * 1000);
    activeIntervals.push(setInterval(runReadingTranscriptPurge, READING_TRANSCRIPT_PURGE_INTERVAL_MS));
  }

  if (process.env.RUN_HOMEWORK_TRANSCRIPT_PURGE_JOB !== "false") {
    const runHomeworkTranscriptPurge = async () => {
      try {
        await runHomeworkTranscriptPurgeJob();
      } catch (err) {
        reportJobError("Homework transcript purge job", err);
      }
    };
    // First run 5 minutes after startup, then every 24 hours.
    setTimeout(runHomeworkTranscriptPurge, 5 * 60 * 1000);
    activeIntervals.push(setInterval(runHomeworkTranscriptPurge, HOMEWORK_TRANSCRIPT_PURGE_INTERVAL_MS));
  }

  if (process.env.RUN_INBOX_ASSISTANT_JOB !== "false") {
    const runInboxAssistant = async () => {
      try {
        await runInboxAssistantJob({ env: process.env });
      } catch (err) {
        reportJobError("Inbox Assistant job", err);
      }
    };
    // First run 6 minutes after startup, then every hour.
    setTimeout(runInboxAssistant, 6 * 60 * 1000);
    activeIntervals.push(setInterval(runInboxAssistant, INBOX_ASSISTANT_JOB_INTERVAL_MS));
  }

  if (process.env.RUN_INBOX_NEWSLETTER_AUTOREPLY_JOB !== "false") {
    const INBOX_NEWSLETTER_AUTOREPLY_INTERVAL_MS = 15 * 60 * 1000;
    let newsletterAutoReplyRunning = false;
    const runInboxNewsletterAutoReply = async () => {
      if (newsletterAutoReplyRunning) return;
      newsletterAutoReplyRunning = true;
      try {
        await runInboxNewsletterAutoReplyJob();
      } catch (err) {
        reportJobError("Inbox newsletter auto-reply job", err);
      } finally {
        newsletterAutoReplyRunning = false;
      }
    };
    // First run 7 minutes after startup (staggered from the inbox job), then every 15 minutes.
    setTimeout(runInboxNewsletterAutoReply, 7 * 60 * 1000);
    activeIntervals.push(setInterval(runInboxNewsletterAutoReply, INBOX_NEWSLETTER_AUTOREPLY_INTERVAL_MS));
  }

  if (process.env.RUN_INBOX_HOMEWORK_AUTOREPLY_JOB !== "false") {
    const INBOX_HOMEWORK_AUTOREPLY_INTERVAL_MS = 15 * 60 * 1000;
    let homeworkAutoReplyRunning = false;
    const runInboxHomeworkAutoReply = async () => {
      if (homeworkAutoReplyRunning) return;
      homeworkAutoReplyRunning = true;
      try {
        await runInboxHomeworkAutoReplyJob();
      } catch (err) {
        reportJobError("Inbox homework auto-reply job", err);
      } finally {
        homeworkAutoReplyRunning = false;
      }
    };
    // First run 8 minutes after startup (staggered from the newsletter job), then every 15 minutes.
    setTimeout(runInboxHomeworkAutoReply, 8 * 60 * 1000);
    activeIntervals.push(setInterval(runInboxHomeworkAutoReply, INBOX_HOMEWORK_AUTOREPLY_INTERVAL_MS));
  }

  if (process.env.RUN_INBOX_AUTO_SCAN_JOB !== "false") {
    const INBOX_AUTO_SCAN_INTERVAL_MS = 15 * 60 * 1000;
    let autoScanRunning = false;
    const runInboxAutoScan = async () => {
      if (autoScanRunning) return;
      autoScanRunning = true;
      try {
        await runInboxAutoScanJob();
      } catch (err) {
        reportJobError("Inbox auto-scan job", err);
      } finally {
        autoScanRunning = false;
      }
    };
    // First run 9 minutes after startup (staggered from the homework job), then every 15 minutes.
    setTimeout(runInboxAutoScan, 9 * 60 * 1000);
    activeIntervals.push(setInterval(runInboxAutoScan, INBOX_AUTO_SCAN_INTERVAL_MS));
  }
});

// Graceful shutdown handling
let shuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 10 * 1000;
const gracefulShutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received. Starting graceful shutdown...`);

  // Never hang: open WebSocket connections can keep server.close() waiting.
  setTimeout(() => {
    logger.error('graceful_shutdown_timed_out', { timeoutMs: SHUTDOWN_TIMEOUT_MS });
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  // BE-040: Clear all scheduled job intervals
  for (const handle of activeIntervals) {
    clearInterval(handle);
  }
  logger.info(`Cleared ${activeIntervals.length} scheduled job intervals`);

  try {
    // Stop accepting new requests and drop idle keep-alive connections
    if (server) {
      server.closeIdleConnections?.();
      await new Promise((resolve) => {
        server.close(() => {
          logger.info('HTTP server closed');
          resolve();
        });
      });
    }

    // Close database connection
    const mongoose = (await import('mongoose')).default;
    await mongoose.connection.close();
    logger.info('MongoDB connection closed');

    logger.info('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

// Handle shutdown signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

// A promise nobody awaited failed. That is a bug to fix, but not a reason to
// take the whole API and every background job down, so log it and carry on.
process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', {
    error: reason instanceof Error ? reason : { value: String(reason) },
  });
});

export default app;
