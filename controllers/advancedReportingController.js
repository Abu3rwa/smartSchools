import crypto from "node:crypto";
import mongoose from "mongoose";
import { asyncHandler } from "../middleware/errorHandler.js";
import aiService from "../services/aiservice.js";
import emailService from "../services/emailService.js";
import { ReportTemplate } from "../models/ReportTemplate.js";
import { ReportProfile } from "../models/ReportProfile.js";
import { ReportDraft } from "../models/ReportDraft.js";
import { AITokenUsage } from "../models/AITokenUsage.js";
import {
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
} from "date-fns";
import {
  normalizeLanguageCode,
  resolveRequestedLanguages,
  toLegacyLanguageValue,
} from "../utils/aiLanguageUtils.js";
import {
  buildSectionsPromptContext,
  planSections,
  validateReportConfig,
} from "../config/reportGeneratorConfig.js";
import { ensureTeacherCanAccessClass } from "../services/mapPracticeAccessService.js";
import {
  SENDING_LEASE_ERROR,
  expireStaleSending
} from "../services/reportDraftLease.js";
import gmailOAuthService from "../services/gmailOAuthService.js";
import {
  prepareEvidenceStage,
  summarizeEvidence,
} from "../services/advancedReportEvidenceStage.js";
import { sanitizeDraftContent } from "../services/reportDraftContent.js";
import { renderDraftPrintHtml } from "../services/reportDraftPrintService.js";
import { refId, userIsAdmin, userSchoolId } from "../services/reportAccessScope.js";
import logger from "../utils/logger.js";

const TEACHER_REMARK_MAX = 1200;
const normalizeTeacherRemark = (value) =>
  String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, TEACHER_REMARK_MAX);


// R14: the same payload replayed with the same key answers with the draft that
// was already paid for, instead of generating (and charging) a second one.
const replayDraftResponse = (existing) => ({
  success: true,
  data: {
    replay: true,
    draft: {
      _id: existing._id,
      status: existing.status,
      createdAt: existing.createdAt,
    },
    report: existing.content,
    studentId: refId(existing.student),
    reportType: existing.reportType,
    language: existing.language,
    requestedLanguages: existing.requestedLanguages || [],
    period: existing.period,
    dateRange: existing.dateRange,
    tokenUsage: existing.tokenUsage,
    evidence: existing.evidenceSnapshot || null,
  },
});

/**
 * @desc    Generate advanced AI report with multi-language and email support
 * @route   POST /api/reports/generate-advanced
 * @access  Private (Teacher/Admin)
 */
export const generateAdvancedReport = asyncHandler(async (req, res) => {
  const {
    studentId,
    reportType = "monthly",
    language = "english",
    requestedLanguages,
    primaryLanguage,
    secondaryLanguage,
    customPrompt,
    teacherRemark,
    subjectId,
    regenerateFrom,
    recipients = {
      student: true,
      mother: true,
      father: true,
      guardian: true,
      teacher: false,
    },
  } = req.body;

  // R14: a client retry (network drop, 180 s timeout) sends the same key and
  // must get the draft the first attempt created, not a second one.
  const idempotencyHeader = req.get?.("Idempotency-Key");
  let idempotencyKey = null;
  if (idempotencyHeader !== undefined) {
    if (
      typeof idempotencyHeader !== "string" ||
      !idempotencyHeader.trim() ||
      idempotencyHeader.length > 200
    ) {
      return res.status(400).json({
        success: false,
        code: "INVALID_IDEMPOTENCY_KEY",
        message: "The Idempotency-Key header must be a single text value of 1-200 characters.",
      });
    }
    idempotencyKey = idempotencyHeader.trim();
  }
  const idempotencyScope = () => ({
    teacher: req.user._id,
    school: req.user.school?._id || req.user.school,
    idempotencyKey,
  });
  if (idempotencyKey) {
    const replay = await ReportDraft.findOne(idempotencyScope());
    if (replay) return res.json(replayDraftResponse(replay));
  }

  // R11: regenerating replaces the teacher's previous draft. It is refused
  // before any AI work when that draft may already have reached the family.
  let previousDraft = null;
  if (regenerateFrom !== undefined && regenerateFrom !== null && regenerateFrom !== "") {
    if (typeof regenerateFrom !== "string" || !mongoose.isValidObjectId(regenerateFrom)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_REGENERATE_FROM",
        message: "regenerateFrom must be the id of the draft being replaced.",
      });
    }
    previousDraft = await ReportDraft.findById(regenerateFrom);
    if (!previousDraft) {
      return res.status(404).json({ success: false, message: "The draft being replaced was not found." });
    }
    if (previousDraft.school.toString() !== userSchoolId(req.user)) {
      return res.status(403).json({ success: false, message: "Not authorized to replace this draft." });
    }
    if (
      refId(previousDraft.teacher) !== req.user._id.toString() &&
      !userIsAdmin(req.user)
    ) {
      return res.status(403).json({ success: false, message: "Not authorized to replace this draft." });
    }
    if (!["draft", "approved", "failed"].includes(previousDraft.status)) {
      return res.status(409).json({
        success: false,
        code: "DRAFT_NOT_SUPERSEDABLE",
        message:
          "This report was already sent, or its delivery is unconfirmed. Regenerating cannot replace it.",
      });
    }
  }

  // Same validation, access, period, profile and evidence rules as generate.
  const stage = await prepareEvidenceStage(req, req.body);
  if (stage.error) {
    return res.status(stage.error.status).json({
      success: false,
      ...(stage.error.code ? { code: stage.error.code } : {}),
      message: stage.error.message,
    });
  }
  const {
    student,
    evidencePack,
    resolvedSources,
    requestedSections,
    effectiveProfile,
    effectiveClassId,
    startDate,
    endDate,
    period,
    effectiveReportType,
    resolvedAcademicYear,
    resolvedTerm,
  } = stage;


  // A failed source is missing evidence, not "no data". The teacher must
  // explicitly acknowledge it before the AI writes around the gap.
  if (evidencePack.failedSources.length > 0 && !req.body.acknowledgeFailedSources) {
    return res.status(409).json({
      success: false,
      code: "EVIDENCE_PARTIAL",
      message: `Some data sources could not be read: ${evidencePack.failedSources.join(", ")}. Generate without them?`,
      failedSources: evidencePack.failedSources,
    });
  }

  if (evidencePack.availableSources.length === 0) {
    const detail =
      evidencePack.failedSources.length > 0
        ? ` Could not read: ${evidencePack.failedSources.join(", ")}.`
        : "";
    return res.status(400).json({
      success: false,
      message: `No data found for this student in the specified period across any selected source.${detail}`,
    });
  }

  // Only sections that still have evidence are requested; the prompt is told
  // which sections and sources produced nothing, so it never fills the gap.
  const sectionPlan = planSections({
    requestedSections,
    enabledSources: resolvedSources || Object.keys(evidencePack.results),
    results: evidencePack.results,
  });
  const sectionsPromptContext = buildSectionsPromptContext({
    sections: sectionPlan.sections,
    dropped: sectionPlan.dropped,
    results: evidencePack.results,
  });

  // 5. Generate AI Report
  const normalizedRequestedLanguages = resolveRequestedLanguages({
    requestedLanguages,
    primaryLanguage,
    secondaryLanguage,
    language,
    max: 2,
  });
  const normalizedLegacyLanguage = toLegacyLanguageValue(
    normalizedRequestedLanguages,
  );

  const reportResult = await aiService.generateAdvancedReport({
    studentData: student,
    // The collector already scoped and returned these rows; querying again
    // could read a different snapshot from the one the evidence pack used.
    grades: evidencePack.results.grades?.rows || [],
    period,
    teacher: req.user,
    language: normalizedLegacyLanguage,
    requestedLanguages: normalizedRequestedLanguages,
    reportType,
    dateRange: { startDate, endDate },
    customPrompt,
    evidencePack,
    profile: effectiveProfile,
    sections: sectionPlan.sections,
    sectionsPromptContext,
    userId: req.user._id,
    schoolId: student.school._id,
  });

  // 6. Save as draft (never send immediately — teacher reviews first)
  let draft;
  try {
    draft = await ReportDraft.create({
      school: student.school._id,
      student: studentId,
      teacher: req.user._id,
      status: "draft",
      reportType: effectiveReportType,
      period,
      dateRange: { startDate, endDate },
      language: reportResult.language || normalizedLegacyLanguage,
      requestedLanguages:
        reportResult.requestedLanguages || normalizedRequestedLanguages,
      content: reportResult.text,
      // Verbatim from the teacher: not part of the AI prompt, never rewritten.
      teacherRemark: normalizeTeacherRemark(teacherRemark),
      evidenceSnapshot: summarizeEvidence(evidencePack),
      profileId: effectiveProfile?._id || null,
      config: {
        sources: resolvedSources || Object.keys(evidencePack.results),
        sections: requestedSections,
        subjectId: subjectId || null,
        classId: effectiveClassId || null,
        reportType: effectiveReportType,
        academicYear: resolvedAcademicYear,
        term: resolvedTerm,
        profileId: effectiveProfile?._id || null,
        profileUpdatedAt: effectiveProfile?.updatedAt || null,
        customPromptHash: customPrompt
          ? crypto.createHash("sha256").update(String(customPrompt)).digest("hex")
          : null,
      },
      recipients,
      idempotencyKey,
      tokenUsage: {
        inputTokens: reportResult.tokenUsage?.inputTokens || 0,
        outputTokens: reportResult.tokenUsage?.outputTokens || 0,
        totalTokens: reportResult.tokenUsage?.totalTokens || 0,
      },
    });
  } catch (createError) {
    // Two retries raced: the unique (teacher, key) scope lets only one draft
    // exist, and the loser answers with the winner.
    if (idempotencyKey && createError?.code === 11000) {
      const existing = await ReportDraft.findOne(idempotencyScope());
      if (existing) return res.json(replayDraftResponse(existing));
    }
    throw createError;
  }

  // A draft that may have reached the family is never replaced silently; the
  // conditional update keeps a race from cancelling a report sent meanwhile.
  let superseded = false;
  if (previousDraft) {
    const result = await ReportDraft.updateOne(
      { _id: previousDraft._id, status: { $in: ["draft", "approved", "failed"] } },
      { $set: { status: "cancelled", supersededBy: draft._id } }
    );
    superseded = Boolean(result?.modifiedCount || result?.nModified);
  }

  // Per-generation observability: statuses and timings per source, how many AI
  // calls were paid for, and token use. Deliberately no student id, name or
  // email — the draft id is the only key needed to join this to a record.
  logger.info("advanced_report_generated", {
    draftId: String(draft._id),
    reportType: effectiveReportType,
    language: normalizedLegacyLanguage,
    sourceStatuses: Object.fromEntries(
      Object.entries(evidencePack.results).map(([key, value]) => [key, value.status])
    ),
    sourceDurationsMs: evidencePack.durations || {},
    aiCallCount: reportResult.aiCallCount || 1,
    inputTokens: reportResult.tokenUsage?.inputTokens || 0,
    outputTokens: reportResult.tokenUsage?.outputTokens || 0,
    totalTokens: reportResult.tokenUsage?.totalTokens || 0,
  });

  res.json({
    success: true,
    data: {
      draft: {
        _id: draft._id,
        status: draft.status,
        createdAt: draft.createdAt,
      },
      report: reportResult.text,
      studentId,
      reportType,
      language: reportResult.language || normalizedLegacyLanguage,
      requestedLanguages:
        reportResult.requestedLanguages || normalizedRequestedLanguages,
      period,
      dateRange: { startDate, endDate },
      tokenUsage: reportResult.tokenUsage,
      evidence: summarizeEvidence(evidencePack),
      supersededDraftId: superseded ? previousDraft._id : null,
    },
  });
});

/**
 * @desc    Pre-check which sources have data before spending AI credits
 * @route   POST /api/reports/evidence-preview
 * @access  Private (Teacher/Admin)
 */
export const previewReportEvidence = asyncHandler(async (req, res) => {
  // Same configuration, access and period rules as generate — no AI, no draft.
  const stage = await prepareEvidenceStage(req, req.body);
  if (stage.error) {
    return res.status(stage.error.status).json({
      success: false,
      ...(stage.error.code ? { code: stage.error.code } : {}),
      message: stage.error.message,
    });
  }

  res.json({
    success: true,
    data: {
      ...summarizeEvidence(stage.evidencePack),
      period: stage.period,
      reportType: stage.effectiveReportType,
      dateRange: { startDate: stage.startDate, endDate: stage.endDate },
    },
  });
});

/**
 * @desc    Get report templates for a school
 * @route   GET /api/reports/templates
 * @access  Private (Teacher/Admin)
 */
export const getReportTemplates = asyncHandler(async (req, res) => {
  const { type, language } = req.query;
  const schoolId = req.user.school;

  const query = { schoolId, isActive: true };
  if (type) query.type = type;
  if (language) {
    const normalized = normalizeLanguageCode(language);
    if (normalized === "en") query.language = { $in: ["en", "english"] };
    else if (normalized === "ar") query.language = { $in: ["ar", "arabic"] };
    else if (normalized) query.language = normalized;
    else
      query.language = String(language || "")
        .trim()
        .toLowerCase();
  }

  const templates = await ReportTemplate.find(query)
    .populate("createdBy", "firstName lastName")
    .sort({ isDefault: -1, createdAt: -1 });

  res.json({
    success: true,
    data: templates,
  });
});

/**
 * @desc    Create a new report template
 * @route   POST /api/reports/templates
 * @access  Private (Teacher/Admin)
 */
export const createReportTemplate = asyncHandler(async (req, res) => {
  const { name, type, language, customPrompt, variables = [] } = req.body;

  const template = new ReportTemplate({
    schoolId: req.user.school,
    name,
    type,
    language:
      normalizeLanguageCode(language) ||
      String(language || "en")
        .trim()
        .toLowerCase(),
    customPrompt,
    variables,
    createdBy: req.user._id,
  });

  await template.save();

  res.status(201).json({
    success: true,
    data: template,
  });
});

/**
 * @desc    Get token usage analytics for a user
 * @route   GET /api/reports/token-usage/:userId
 * @access  Private (Teacher/Admin)
 */
export const getTokenUsage = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { period = "monthly", year } = req.query;

  // IDOR prevention: only admins can view other users' token usage
  const targetUserId = userId || req.user._id;
  if (
    targetUserId.toString() !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Access denied" });
  }
  const schoolId = req.schoolId;

  // Calculate date range for the period
  const now = new Date();
  const targetYear = year || now.getFullYear();
  let startDate, endDate;

  switch (period) {
    case "weekly":
      startDate = startOfWeek(now);
      endDate = endOfWeek(now);
      break;
    case "monthly":
      startDate = startOfMonth(new Date(targetYear, now.getMonth()));
      endDate = endOfMonth(new Date(targetYear, now.getMonth()));
      break;
    case "yearly":
      startDate = startOfYear(new Date(targetYear, 0));
      endDate = endOfYear(new Date(targetYear, 11));
      break;
    default:
      startDate = startOfMonth(now);
      endDate = endOfMonth(now);
  }

  const usage = await AITokenUsage.aggregate([
    {
      $match: {
        user: new mongoose.Types.ObjectId(targetUserId),
        school: new mongoose.Types.ObjectId(schoolId),
        timestamp: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: {
          reportType: "$reportType",
          language: "$language",
        },
        totalTokens: { $sum: "$totalTokens" },
        totalCost: { $sum: "$estimatedCost" },
        reportCount: { $sum: 1 },
      },
    },
    {
      $group: {
        _id: "$_id.reportType",
        languages: {
          $push: {
            language: "$_id.language",
            totalTokens: "$totalTokens",
            totalCost: "$totalCost",
            reportCount: "$reportCount",
          },
        },
        totalTokens: { $sum: "$totalTokens" },
        totalCost: { $sum: "$totalCost" },
        totalReports: { $sum: "$reportCount" },
      },
    },
    {
      $sort: { totalTokens: -1 },
    },
  ]);

  const summary = await AITokenUsage.aggregate([
    {
      $match: {
        user: new mongoose.Types.ObjectId(targetUserId),
        school: new mongoose.Types.ObjectId(schoolId),
        timestamp: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: null,
        totalTokens: { $sum: "$totalTokens" },
        totalCost: { $sum: "$estimatedCost" },
        reportCount: { $sum: 1 },
      },
    },
  ]);

  res.json({
    success: true,
    data: {
      period,
      dateRange: { startDate, endDate },
      usage,
      summary: summary[0] || { totalTokens: 0, totalCost: 0, reportCount: 0 },
    },
  });
});

/**
 * @desc    Get token usage analytics for a school
 * @route   GET /api/reports/token-usage/school/:schoolId
 * @access  Private (Admin)
 */
export const getSchoolTokenUsage = asyncHandler(async (req, res) => {
  // Always use authenticated user's school — ignore URL-provided schoolId
  const schoolId = req.schoolId;
  const { period = "monthly", year } = req.query;

  // Calculate date range
  const now = new Date();
  const targetYear = year || now.getFullYear();
  let startDate, endDate;

  switch (period) {
    case "weekly":
      startDate = startOfWeek(now);
      endDate = endOfWeek(now);
      break;
    case "monthly":
      startDate = startOfMonth(new Date(targetYear, now.getMonth()));
      endDate = endOfMonth(new Date(targetYear, now.getMonth()));
      break;
    case "yearly":
      startDate = startOfYear(new Date(targetYear, 0));
      endDate = endOfYear(new Date(targetYear, 11));
      break;
    default:
      startDate = startOfMonth(now);
      endDate = endOfMonth(now);
  }

  const usage = await AITokenUsage.aggregate([
    {
      $match: {
        school: new mongoose.Types.ObjectId(schoolId),
        timestamp: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "user",
        foreignField: "_id",
        as: "userInfo",
      },
    },
    {
      $unwind: {
        path: "$userInfo",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $group: {
        _id: "$user",
        userInfo: { $first: "$userInfo" },
        totalTokens: { $sum: "$totalTokens" },
        totalCost: { $sum: "$estimatedCost" },
        reportCount: { $sum: 1 },
      },
    },
    {
      $project: {
        userName: {
          $trim: {
            input: {
              $concat: [
                { $ifNull: ["$userInfo.firstName", ""] },
                " ",
                { $ifNull: ["$userInfo.lastName", ""] },
              ],
            },
          },
        },
        email: { $ifNull: ["$userInfo.email", ""] },
        totalTokens: 1,
        totalCost: 1,
        reportCount: 1,
      },
    },
    {
      $sort: { totalTokens: -1 },
    },
  ]);

  const summary = await AITokenUsage.aggregate([
    {
      $match: {
        school: new mongoose.Types.ObjectId(schoolId),
        timestamp: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: null,
        totalTokens: { $sum: "$totalTokens" },
        totalCost: { $sum: "$estimatedCost" },
        reportCount: { $sum: 1 },
      },
    },
  ]);

  res.json({
    success: true,
    data: {
      period,
      dateRange: { startDate, endDate },
      usage,
      summary: summary[0] || { totalTokens: 0, totalCost: 0, reportCount: 0 },
    },
  });
});

/**
 * @desc    Get report history
 * @route   GET /api/reports/history
 * @access  Private (Teacher/Admin)
 */
export const getReportHistory = asyncHandler(async (req, res) => {
  const {
    studentId,
    teacherId,
    reportType,
    language,
    page = 1,
    limit = 20,
  } = req.query;

  const query = {};
  if (studentId) query.student = studentId;
  // Teachers see only their own reports; only admins may browse by teacher.
  if (userIsAdmin(req.user)) {
    if (teacherId) query.user = teacherId;
  } else {
    query.user = req.user._id;
  }
  if (reportType) query.reportType = reportType;
  if (language) {
    const normalized = normalizeLanguageCode(language);
    if (normalized === "en") query.language = { $in: ["en", "english"] };
    else if (normalized === "ar") query.language = { $in: ["ar", "arabic"] };
    else if (normalized) query.language = normalized;
    else
      query.language = String(language || "")
        .trim()
        .toLowerCase();
  }

  // Always scope to the requesting user's school
  query.school = req.user.school?._id || req.user.school;

  const reports = await AITokenUsage.find(query)
    .populate("student", "firstName lastName email")
    .populate("user", "firstName lastName email")
    .populate("school", "name")
    .sort({ timestamp: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await AITokenUsage.countDocuments(query);

  res.json({
    success: true,
    data: {
      reports,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    },
  });
});

/**
 * @desc    Get email delivery status for a report
 * @route   GET /api/reports/email-status/:reportId
 * @access  Private (Teacher/Admin)
 */
export const getEmailStatus = asyncHandler(async (req, res) => {
  const { reportId } = req.params;

  // Verify the report belongs to the requesting user's school and that the
  // requester owns it (delivery details include family email addresses).
  // Draft sends live in ReportDraft; legacy AI reports live in AITokenUsage.
  const draft = await ReportDraft.findById(reportId).select("school teacher");
  const record = draft || (await AITokenUsage.findById(reportId).select("school user"));
  if (!record) {
    return res.status(404).json({ success: false, message: "Report not found." });
  }
  if (record.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }
  if (
    refId(draft ? draft.teacher : record.user) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  const status = await emailService.getEmailStatus(reportId);

  res.json({
    success: true,
    data: status,
  });
});

/**
 * @desc    Retry failed emails for a report
 * @route   POST /api/reports/retry-emails/:reportId
 * @access  Private (Teacher/Admin)
 */
export const retryFailedEmails = asyncHandler(async (req, res) => {
  const { reportId } = req.params;

  // Same ownership rules as email status; legacy AITokenUsage IDs still work.
  const draft = await ReportDraft.findById(reportId)
    .select("school teacher status sendingStartedAt updatedAt");
  const record = draft || (await AITokenUsage.findById(reportId).select("school user"));
  if (!record) {
    return res.status(404).json({ success: false, message: "Report not found." });
  }
  if (record.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }
  if (
    refId(draft ? draft.teacher : record.user) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // Retrying is a send action: a live claim stays claimed, and a stale one is
  // unconfirmed rather than a licence to resend.
  if (draft?.status === "sending") {
    const released = await expireStaleSending({ draft });
    if (!released) {
      return res.status(409).json({
        success: false,
        code: "SEND_IN_PROGRESS",
        message: "This draft is being sent right now. Refresh and try again.",
      });
    }
    return res.status(400).json({
      success: false,
      code: "CHECK_DELIVERY_STATUS",
      message: SENDING_LEASE_ERROR,
    });
  }

  const results = await emailService.retryFailedEmails(reportId);

  res.json({
    success: true,
    data: results,
  });
});

/**
 * @desc    Test email configuration
 * @route   GET /api/reports/test-email
 * @access  Private (Admin)
 */
export const testEmailConfiguration = asyncHandler(async (req, res) => {
  const result = await emailService.testEmailConfiguration(req.user._id);

  res.json({
    success: result.success,
    message: result.message,
    data: result,
  });
});

/**
 * @desc    Update a report template
 * @route   PUT /api/reports/templates/:id
 * @access  Private (Teacher/Admin)
 */
export const updateReportTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, type, language, customPrompt, variables, isActive, isDefault } =
    req.body;

  const template = await ReportTemplate.findById(id);
  if (!template) {
    return res
      .status(404)
      .json({ success: false, message: "Template not found" });
  }

  // Verify school ownership
  if (template.schoolId.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({
      success: false,
      message: "Not authorized to update this template",
    });
  }

  // Update fields
  if (name) template.name = name;
  if (type) template.type = type;
  if (language) {
    template.language =
      normalizeLanguageCode(language) ||
      String(language || "")
        .trim()
        .toLowerCase();
  }
  if (customPrompt !== undefined) template.customPrompt = customPrompt;
  if (variables) template.variables = variables;
  if (isActive !== undefined) template.isActive = isActive;
  if (isDefault !== undefined) template.isDefault = isDefault;

  await template.save();

  res.json({
    success: true,
    data: template,
  });
});

/**
 * @desc    Delete a report template
 * @route   DELETE /api/reports/templates/:id
 * @access  Private (Teacher/Admin)
 */
export const deleteReportTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const template = await ReportTemplate.findById(id);
  if (!template) {
    return res
      .status(404)
      .json({ success: false, message: "Template not found" });
  }

  // Verify school ownership
  if (template.schoolId.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({
      success: false,
      message: "Not authorized to delete this template",
    });
  }

  await template.deleteOne();

  res.json({
    success: true,
    message: "Template deleted successfully",
  });
});

// ─── Report Profile CRUD ────────────────────────────────────────────

/**
 * @desc    Get report profiles for the current teacher/school
 * @route   GET /api/reports/profiles
 * @access  Private (Teacher/Admin)
 */
export const getReportProfiles = asyncHandler(async (req, res) => {
  const { classId } = req.query;
  const schoolId = req.user.school;
  const teacherId = req.user._id;

  const query = { school: schoolId, isActive: true };

  if (classId) {
    query.$or = [
      { scope: "class", classId },
      { scope: "teacher", teacher: teacherId },
      { scope: "school" },
    ];
  } else {
    query.$or = [{ scope: "teacher", teacher: teacherId }, { scope: "school" }];
  }

  const profiles = await ReportProfile.find(query)
    .populate("createdBy", "firstName lastName")
    .populate("classId", "name grade section")
    .sort({ isDefault: -1, createdAt: -1 });

  res.json({ success: true, data: profiles });
});

/**
 * @desc    Resolve the effective profile for a teacher + class
 * @route   GET /api/reports/profiles/effective
 * @access  Private (Teacher/Admin)
 */
export const getEffectiveProfile = asyncHandler(async (req, res) => {
  const { classId } = req.query;
  const schoolId = req.user.school;
  const teacherId = req.user._id;

  const profile = await ReportProfile.resolveEffective({
    schoolId,
    teacherId,
    classId,
  });

  res.json({
    success: true,
    data: profile,
    meta: { resolved: !!profile },
  });
});

/**
 * @desc    Create a report profile
 * @route   POST /api/reports/profiles
 * @access  Private (Teacher/Admin)
 */
export const createReportProfile = asyncHandler(async (req, res) => {
  const {
    name,
    scope = "teacher",
    description,
    sources,
    sections,
    templatePrompt,
    defaultLanguage,
    secondaryLanguage,
    classId,
    isDefault,
  } = req.body;

  if (!name || !name.trim()) {
    return res
      .status(400)
      .json({ success: false, message: "Profile name is required." });
  }

  const validScopes = ["school", "teacher", "class"];
  if (!validScopes.includes(scope)) {
    return res.status(400).json({
      success: false,
      message: `Scope must be one of: ${validScopes.join(", ")}`,
    });
  }

  if (scope === "class" && !classId) {
    return res.status(400).json({
      success: false,
      message: "classId is required for class-scoped profiles.",
    });
  }

  if (scope === "school" && !userIsAdmin(req.user)) {
    return res.status(403).json({
      success: false,
      message: "Only admins can create school-scoped profiles.",
    });
  }

  const configCheck = validateReportConfig({ sources, sections });
  if (!configCheck.ok) {
    return res
      .status(400)
      .json({ success: false, code: configCheck.code, message: configCheck.message });
  }
  if (Array.isArray(sources) && sources.length === 0) {
    return res.status(400).json({
      success: false,
      code: "EMPTY_SOURCES",
      message: "Select at least one data source for this template.",
    });
  }

  if (
    scope === "class" &&
    !(await ensureTeacherCanAccessClass({ req, classId }))
  ) {
    return res.status(403).json({
      success: false,
      message: "You can only create a class template for a class you teach.",
    });
  }

  const profile = new ReportProfile({
    school: req.user.school,
    scope,
    teacher: scope === "teacher" ? req.user._id : null,
    classId: scope === "class" ? classId : null,
    name: name.trim(),
    description: description?.trim() || "",
    sources: sources || ["grades", "spelling", "attendance", "homework"],
    sections: sections || undefined,
    templatePrompt: templatePrompt?.trim() || "",
    defaultLanguage: defaultLanguage || "en",
    secondaryLanguage: secondaryLanguage || null,
    isDefault: isDefault || false,
    createdBy: req.user._id,
  });

  await profile.save();

  res.status(201).json({ success: true, data: profile });
});

/**
 * @desc    Update a report profile
 * @route   PUT /api/reports/profiles/:id
 * @access  Private (Teacher/Admin)
 */
export const updateReportProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const profile = await ReportProfile.findById(id);

  if (!profile) {
    return res
      .status(404)
      .json({ success: false, message: "Profile not found." });
  }

  if (profile.school.toString() !== (req.user.school?._id || req.user.school)?.toString()) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    profile.createdBy.toString() !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (profile.scope === "class" && profile.classId) {
    const canUseClass = await ensureTeacherCanAccessClass({
      req,
      classId: profile.classId,
    });
    if (!canUseClass) {
      return res.status(403).json({
        success: false,
        message: "You can only change a template for a class you teach.",
      });
    }
  }

  if (profile.scope === "school" && req.body.isDefault === true && !userIsAdmin(req.user)) {
    return res.status(403).json({
      success: false,
      message: "Only admins can make a school-wide template the default.",
    });
  }

  const configCheck = validateReportConfig({
    sources: req.body.sources,
    sections: req.body.sections,
  });
  if (!configCheck.ok) {
    return res
      .status(400)
      .json({ success: false, code: configCheck.code, message: configCheck.message });
  }
  if (Array.isArray(req.body.sources) && req.body.sources.length === 0) {
    return res.status(400).json({
      success: false,
      code: "EMPTY_SOURCES",
      message: "Select at least one data source for this template.",
    });
  }

  const allowed = [
    "name",
    "description",
    "sources",
    "sections",
    "templatePrompt",
    "defaultLanguage",
    "secondaryLanguage",
    "isActive",
    "isDefault",
  ];

  for (const field of allowed) {
    if (req.body[field] !== undefined) {
      profile[field] = req.body[field];
    }
  }

  await profile.save();

  res.json({ success: true, data: profile });
});

/**
 * @desc    Delete a report profile
 * @route   DELETE /api/reports/profiles/:id
 * @access  Private (Teacher/Admin)
 */
export const deleteReportProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const profile = await ReportProfile.findById(id);

  if (!profile) {
    return res
      .status(404)
      .json({ success: false, message: "Profile not found." });
  }

  if (profile.school.toString() !== (req.user.school?._id || req.user.school)?.toString()) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    profile.createdBy.toString() !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  await profile.deleteOne();

  res.json({ success: true, message: "Profile deleted." });
});

// ─── Report Draft Workflow ──────────────────────────────────────────

const DRAFT_LIST_FIELDS = "student teacher status reportType period dateRange createdAt";

/**
 * @desc    List drafts for the current teacher
 * @route   GET /api/reports/drafts
 * @access  Private (Teacher/Admin)
 */
export const getReportDrafts = asyncHandler(async (req, res) => {
  const { status, studentId, page = 1, limit = 20, fields } = req.query;
  const schoolId = req.user.school;
  const teacherId = req.user._id;

  // Filters come straight from the URL, so each one is checked before it can
  // reach the database as a query operator or an invalid cast.
  const badRequest = (code, message) =>
    res.status(400).json({ success: false, code, message });

  if (status !== undefined) {
    if (typeof status !== "string") {
      return badRequest("INVALID_STATUS", "status must be a single text value.");
    }
    const statuses = ReportDraft.schema.path("status").enumValues;
    if (!statuses.includes(status.trim())) {
      return badRequest(
        "INVALID_STATUS",
        `status "${status.trim()}" is not a report status. Use one of: ${statuses.join(", ")}.`,
      );
    }
  }

  if (studentId !== undefined) {
    if (typeof studentId !== "string" || !mongoose.isValidObjectId(studentId)) {
      return badRequest("INVALID_STUDENT_ID", "studentId must be a valid student id.");
    }
  }

  const pageNumber = Number(page);
  const limitNumber = Number(limit);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    return badRequest("INVALID_PAGE", "page must be a whole number of 1 or more.");
  }
  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 100) {
    return badRequest("INVALID_LIMIT", "limit must be a whole number between 1 and 100.");
  }

  const query = { school: schoolId };

  if (!userIsAdmin(req.user)) {
    query.teacher = teacherId;
  }
  if (status !== undefined) query.status = status.trim();
  if (studentId !== undefined) query.student = studentId;

  // A draft stuck in "sending" must not be listed as if a send were running.
  await expireStaleSending({
    schoolId,
    teacherId: userIsAdmin(req.user) ? undefined : teacherId,
  });

  const draftsQuery = ReportDraft.find(query)
    .populate("student", "firstName lastName studentId")
    .populate("teacher", "firstName lastName")
    .sort({ createdAt: -1 })
    .limit(limitNumber)
    .skip((pageNumber - 1) * limitNumber);
  // The drafts screen shows one line per draft, so it leaves out the report
  // text, the approved email and the evidence.
  if (fields === "list") draftsQuery.select(DRAFT_LIST_FIELDS).lean();

  const [drafts, total] = await Promise.all([
    draftsQuery,
    ReportDraft.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: {
      drafts,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        pages: Math.ceil(total / limitNumber),
      },
    },
  });
});

/**
 * @desc    Get a single draft by ID
 * @route   GET /api/reports/drafts/:id
 * @access  Private (Teacher/Admin)
 */
export const getReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const draft = await ReportDraft.findById(id)
    .populate("student", "firstName lastName studentId email")
    .populate("teacher", "firstName lastName email");

  if (!draft) {
    return res
      .status(404)
      .json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // Seeing "sending" for longer than the lease means the send died; the reader
  // must see "unknown" (check delivery), not a send that is still running.
  await expireStaleSending({ draft });

  res.json({ success: true, data: draft });
});

/**
 * @desc    Update draft content (teacher edits the generated report)
 * @route   PATCH /api/reports/drafts/:id
 * @access  Private (Teacher/Admin)
 */
export const updateReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { content, recipients, teacherRemark, revision } = req.body;

  // R19: edited report text is stored already sanitized — the same whitelist
  // the AI-generated HTML passes through before it is emailed.
  let sanitizedContent;
  if (content !== undefined) {
    if (typeof content !== "string") {
      return res.status(400).json({
        success: false,
        code: "INVALID_CONTENT",
        message: "The report text must be sent as text.",
      });
    }
    sanitizedContent = sanitizeDraftContent(content);
    if (!sanitizedContent) {
      return res.status(400).json({
        success: false,
        code: "EMPTY_CONTENT",
        message: "The report text cannot be empty.",
      });
    }
  }

  const draft = await ReportDraft.findById(id);
  if (!draft) {
    return res
      .status(404)
      .json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (draft.status !== "draft") {
    return res.status(400).json({
      success: false,
      message: `Cannot edit a ${draft.status} draft. Only drafts in "draft" status can be edited. Reopen it first.`,
    });
  }

  // Optimistic concurrency: a stale tab must not overwrite newer edits.
  if (revision !== undefined && Number(revision) !== (draft.revision || 0)) {
    return res.status(409).json({
      success: false,
      code: "REVISION_CONFLICT",
      message: "This draft was changed elsewhere. Reload it before saving your edits.",
    });
  }

  const changes = {};
  if (content !== undefined) changes.content = sanitizedContent;
  if (recipients !== undefined) changes.recipients = recipients;
  if (teacherRemark !== undefined) changes.teacherRemark = normalizeTeacherRemark(teacherRemark);

  const updated = await ReportDraft.findOneAndUpdate(
    { _id: id, status: "draft", revision: draft.revision || 0 },
    { $set: changes, $inc: { revision: 1 } },
    { new: true }
  );

  if (!updated) {
    return res.status(409).json({
      success: false,
      code: "REVISION_CONFLICT",
      message: "This draft was changed elsewhere. Reload it before saving your edits.",
    });
  }

  res.json({ success: true, data: updated });
});

/**
 * @desc    Approve a draft (freezes content and recipients for sending)
 * @route   POST /api/reports/drafts/:id/approve
 * @access  Private (Teacher/Admin)
 */
export const approveReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { recipients } = req.body;

  const draft = await loadSendableDraft(id);
  if (!draft) {
    return res
      .status(404)
      .json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (draft.status !== "draft") {
    return res.status(400).json({
      success: false,
      message: `Cannot approve a ${draft.status} draft.`,
    });
  }

  if (!draft.student) {
    return res
      .status(410)
      .json({ success: false, message: "The student on this draft no longer exists." });
  }

  if (recipients !== undefined) draft.recipients = recipients;

  const resolvedRecipients = emailService.prepareRecipientList({
    studentData: draft.student,
    recipients: draft.recipients,
    teacher: draft.teacher,
  });
  if (!resolvedRecipients.some((r) => r.type !== "teacher")) {
    return res.status(400).json({
      success: false,
      message: "Select at least one family recipient (student, mother, father or guardian) before approving.",
    });
  }

  // Approval is a promise to send exactly this — fail early if the transport
  // is not connected instead of discovering it after approval.
  const senderId = refId(draft.teacher);
  const connected = await gmailOAuthService.hasValidTokens(senderId);
  if (!connected) {
    return res.status(400).json({
      success: false,
      code: "GMAIL_NOT_CONNECTED",
      message: "Gmail is not connected. Connect the sending account before approving.",
    });
  }

  const schoolName = await emailService.resolveSchoolName(draft.student?.school);
  const rendered = emailService.renderReportEmail({
    reportContent: draft.content,
    language: draft.language,
    requestedLanguages: draft.requestedLanguages,
    studentData: draft.student,
    schoolName,
    teacher: draft.teacher,
    teacherRemark: draft.teacherRemark,
    period: draft.period,
    dateRange: draft.dateRange,
    evidenceSnapshot: draft.evidenceSnapshot,
  });

  let senderEmail = null;
  try {
    const tokenStatus = await gmailOAuthService.getTokenStatus(senderId);
    senderEmail = tokenStatus?.email || null;
  } catch {
    senderEmail = null;
  }

  draft.approvedSnapshot = {
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    recipients: resolvedRecipients.map((r) => ({ email: r.email, name: r.name, type: r.type })),
    senderEmail,
    senderName: `${draft.teacher?.firstName || ""} ${draft.teacher?.lastName || ""}`.trim() || null,
    language: rendered.language,
    requestedLanguages: rendered.requestedLanguages,
    renderedAt: new Date(),
    revision: draft.revision || 0,
  };
  draft.status = "approved";
  draft.approvedAt = new Date();
  draft.approvedBy = req.user._id;

  await draft.save();

  res.json({ success: true, data: draft });
});

/**
 * @desc    Reopen an approved/failed draft for editing (clears the frozen snapshot)
 * @route   POST /api/reports/drafts/:id/reopen
 * @access  Private (Teacher/Admin)
 */
export const reopenReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const draft = await ReportDraft.findById(id);
  if (!draft) {
    return res.status(404).json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // Sent/unknown deliveries are immutable history; sending is in flight.
  if (!["approved", "failed", "partial"].includes(draft.status)) {
    return res.status(400).json({
      success: false,
      message:
        draft.status === "unknown"
          ? "Delivery outcome is unconfirmed. Check the delivery status before making changes."
          : `Cannot reopen a ${draft.status} draft.`,
    });
  }

  draft.status = "draft";
  draft.approvedSnapshot = undefined;
  draft.approvedAt = null;
  draft.approvedBy = null;
  draft.sendError = null;
  draft.revision = (draft.revision || 0) + 1;
  await draft.save();

  res.json({ success: true, data: draft });
});

/**
 * Load a draft with everything the delivery path needs: no projection on
 * student (the recipient list reads parentInfo) plus the school and class
 * names the email template renders.
 */
const loadSendableDraft = (id) =>
  ReportDraft.findById(id)
    .populate({
      path: "student",
      populate: [
        { path: "school", select: "name" },
        { path: "currentClass", select: "name grade section" },
      ],
    })
    .populate("teacher", "firstName lastName email");

/**
 * @desc    Render the exact subject + body a send would deliver, without sending
 * @route   GET /api/reports/drafts/:id/email-preview
 * @access  Private (Teacher/Admin)
 */
export const getDraftEmailPreview = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const draft = await loadSendableDraft(id);
  if (!draft) {
    return res.status(404).json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // The preview contains the full report and family addresses — owner only.
  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (!draft.student) {
    return res
      .status(410)
      .json({ success: false, message: "The student on this draft no longer exists." });
  }

  const schoolName = await emailService.resolveSchoolName(draft.student?.school);
  const rendered = emailService.renderReportEmail({
    reportContent: draft.content,
    language: draft.language,
    requestedLanguages: draft.requestedLanguages,
    studentData: draft.student,
    schoolName,
    teacher: draft.teacher,
    teacherRemark: draft.teacherRemark,
    period: draft.period,
    dateRange: draft.dateRange,
    evidenceSnapshot: draft.evidenceSnapshot,
  });

  const recipients = emailService.prepareRecipientList({
    studentData: draft.student,
    recipients: draft.recipients,
    teacher: draft.teacher,
  });

  res.json({
    success: true,
    data: {
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      language: rendered.language,
      requestedLanguages: rendered.requestedLanguages,
      recipients: recipients.map((r) => ({ email: r.email, name: r.name, type: r.type })),
      status: draft.status,
    },
  });
});

/**
 * @desc    Print the frozen approved report as an A4 sheet
 * @route   GET /api/reports/drafts/:id/print
 * @access  Private (Teacher/Admin)
 */
export const printReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const draft = await ReportDraft.findById(id);
  if (!draft) {
    return res.status(404).json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // The sheet carries the full report — owner or admin only.
  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (!["approved", "sent"].includes(draft.status)) {
    return res.status(409).json({
      success: false,
      code: "DRAFT_NOT_PRINTABLE",
      message: "Only approved or sent reports can be printed.",
    });
  }

  // Approved and sent drafts always carry the frozen copy; a missing snapshot
  // means the record is incomplete and re-rendering would invent a copy.
  if (!draft.approvedSnapshot?.html) {
    return res.status(409).json({
      success: false,
      code: "SNAPSHOT_MISSING",
      message: "This report has no approved copy to print.",
    });
  }

  const html = renderDraftPrintHtml(draft.approvedSnapshot);
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
  );
  res.status(200).send(html);
});

/**
 * @desc    Send an approved draft via email (does NOT regenerate)
 * @route   POST /api/reports/drafts/:id/send
 * @access  Private (Teacher/Admin)
 */
export const sendReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const draft = await loadSendableDraft(id);

  if (!draft) {
    return res
      .status(404)
      .json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // R12: a send left "sending" past its lease is unconfirmed, never re-sent.
  if (draft.status === "sending") {
    const released = await expireStaleSending({ draft });
    if (!released) {
      return res.status(409).json({
        success: false,
        code: "SEND_IN_PROGRESS",
        message: "This draft is being sent right now. Refresh and try again.",
      });
    }
    return res.status(400).json({
      success: false,
      code: "CHECK_DELIVERY_STATUS",
      message: SENDING_LEASE_ERROR,
    });
  }

  // "failed" is re-sendable: the content was already approved and the usual
  // cause (Gmail not connected, provider hiccup) is fixable in place.
  // "partial" goes through per-recipient retry; "unknown" needs a human check.
  if (!["approved", "failed"].includes(draft.status)) {
    const messages = {
      sending: "This draft is already being sent.",
      partial: "Some recipients already received this report. Use retry to deliver only to the failed recipients.",
      unknown: "Delivery could not be confirmed for this report. Check the delivery status before sending again — the family may already have it.",
      sent: "This report has already been sent.",
    };
    return res.status(400).json({
      success: false,
      message: messages[draft.status] || `Cannot send a ${draft.status} draft. It must be approved first.`,
    });
  }

  if (!draft.student) {
    return res
      .status(410)
      .json({ success: false, message: "The student on this draft no longer exists." });
  }

  // Claim the send atomically so a double-click or a replayed request cannot
  // deliver a second copy to the same family.
  const claimed = await ReportDraft.findOneAndUpdate(
    { _id: id, status: { $in: ["approved", "failed"] } },
    {
      $set: {
        status: "sending",
        sendingStartedAt: new Date(),
        sendAttempts: (draft.sendAttempts || 0) + 1
      }
    },
    { new: true }
  );

  if (!claimed) {
    return res.status(409).json({
      success: false,
      message: "This draft is already being sent or has already been sent.",
    });
  }

  draft.status = "sending";
  draft.sendAttempts = claimed.sendAttempts;

  let emailResults;
  try {
    emailResults = await emailService.sendReportEmails({
      reportId: draft._id,
      studentData: draft.student,
      reportContent: draft.content,
      language: draft.language,
      requestedLanguages: draft.requestedLanguages,
      recipients: draft.recipients,
      teacher: draft.teacher,
      teacherRemark: draft.teacherRemark,
      period: draft.period,
      dateRange: draft.dateRange,
      evidenceSnapshot: draft.evidenceSnapshot,
      // Deliver exactly what was approved. Legacy drafts approved before
      // snapshots existed fall back to a fresh render of the stored content.
      frozen: draft.approvedSnapshot?.html ? draft.approvedSnapshot : null,
    });
  } catch (sendErr) {
    // Never leave a draft stranded in "sending" — the teacher must be able to retry.
    emailResults = { success: false, sent: 0, failed: 0, unknown: 0, results: [], message: sendErr.message };
  }

  const sentCount = emailResults.sent || 0;
  const failedCount = emailResults.failed || 0;
  const unknownCount = emailResults.unknown || 0;

  if (unknownCount > 0) {
    draft.status = "unknown";
    draft.sendError = "Provider acceptance could not be confirmed for at least one recipient. Check delivery status before retrying.";
  } else if (sentCount > 0 && failedCount > 0) {
    draft.status = "partial";
    draft.sendError = `Delivered to ${sentCount} recipient(s); ${failedCount} failed. Retry delivers only to the failed recipients.`;
  } else if (sentCount > 0) {
    draft.status = "sent";
    draft.sendError = null;
  } else {
    draft.status = "failed";
    draft.sendError = emailResults.message || emailResults.error || "Send failed";
  }
  if (sentCount > 0) draft.sentAt = new Date();
  await draft.save();

  if (draft.status === "sent") {
    return res.json({ success: true, data: { draft, emailResults } });
  }

  if (draft.status === "failed") {
    return res.status(502).json({
      success: false,
      message: emailResults.message || "Email delivery failed.",
      data: { draft, emailResults },
    });
  }

  // partial / unknown: the request succeeded but delivery is incomplete or
  // unconfirmed — report that honestly instead of a blanket success/failure.
  return res.json({
    success: false,
    code: draft.status === "unknown" ? "DELIVERY_UNKNOWN" : "DELIVERY_PARTIAL",
    message: draft.sendError,
    data: { draft, emailResults },
  });
});

/**
 * @desc    Cancel/delete a draft
 * @route   DELETE /api/reports/drafts/:id
 * @access  Private (Teacher/Admin)
 */
export const cancelReportDraft = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const draft = await ReportDraft.findById(id);
  if (!draft) {
    return res
      .status(404)
      .json({ success: false, message: "Draft not found." });
  }

  if (draft.school.toString() !== userSchoolId(req.user)) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  if (
    refId(draft.teacher) !== req.user._id.toString() &&
    !userIsAdmin(req.user)
  ) {
    return res.status(403).json({ success: false, message: "Not authorized." });
  }

  // R12/R13: an active send cannot be cancelled; a stale one is unconfirmed,
  // and an unconfirmed delivery may already be in the family's inbox.
  if (draft.status === "sending") {
    const released = await expireStaleSending({ draft });
    if (!released) {
      return res.status(409).json({
        success: false,
        code: "SEND_IN_PROGRESS",
        message: "This draft is being sent right now. Refresh and try again.",
      });
    }
  }

  if (!["draft", "approved", "failed"].includes(draft.status)) {
    if (["partial", "unknown"].includes(draft.status)) {
      return res.status(409).json({
        success: false,
        code: "CHECK_DELIVERY_STATUS",
        message:
          "This report may already have reached the family. Check the delivery status before cancelling it.",
      });
    }
    return res.status(400).json({
      success: false,
      message: `Cannot cancel a ${draft.status} draft.`,
    });
  }

  draft.status = "cancelled";
  await draft.save();

  res.json({ success: true, message: "Draft cancelled." });
});
