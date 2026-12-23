import mongoose from 'mongoose';
import { PRACTICE_QUESTION_TYPES } from '../constants/practiceQuestionTypes.js';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { objectiveAnswerDefinitionSchemas } from './questionAnswerDefinitions.js';

const optionSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true },
    text: { type: String, trim: true },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    instruction: { type: String, trim: true, default: '' },
    questionText: { type: String, required: true, trim: true },
    questionType: {
      type: String,
      enum: PRACTICE_QUESTION_TYPES,
      required: true,
    },
    options: [optionSchema],
    ...objectiveAnswerDefinitionSchemas,
    passage: { type: mongoose.Schema.Types.ObjectId, ref: 'AssessmentPassage', default: null },
    passageId: { type: String, trim: true, default: '' },
    passageTitle: { type: String, trim: true, default: '' },
    passageText: { type: String, trim: true, default: '' },
    correctAnswer: { type: String, required: true, trim: true },
    explanation: { type: String, trim: true, default: '' },
    // Optional per-question standard. Never sent to a student; kept so a quiz can
    // feed standard evidence per question (D-phase) instead of one pooled standard.
    standard: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', default: null },
    difficulty: {
      type: String,
      enum: ['easy', 'medium', 'hard'],
      default: 'medium',
    },
    grammarLevel: {
      type: String,
      enum: [
        'beginner',
        'elementary',
        'pre_intermediate',
        'intermediate',
        'upper_intermediate',
        'advanced',
      ],
      default: null,
    },
    skill: { type: String, trim: true, default: '' },
    subskill: { type: String, trim: true, default: '' },
    gradingMode: {
      type: String,
      enum: ['exact_match', 'normalized_match', 'conceptual', 'rubric'],
      default: 'conceptual',
    },
    acceptableAnswers: {
      type: [String],
      default: [],
    },
    modelAnswer: { type: String, trim: true, default: '' },
    rubric: { type: String, trim: true, default: '' },
    evaluationCriteria: { type: String, trim: true, default: '' },
  },
  { _id: true }
);

const editHistorySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, min: 1 },
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    editedAt: { type: Date, default: Date.now },
    changeSummary: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const standardQuestionPoolSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: true,
    },
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StandardAssignment',
      required: true,
    },
    standard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Standard',
      required: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
    },
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
    generatedQuestionCount: {
      type: Number,
      min: 1,
      max: 100,
      required: true,
    },
    generationLanguages: [{
      type: String,
      trim: true,
      lowercase: true,
    }],
    currentVersion: {
      type: Number,
      min: 1,
      default: 1,
    },
    status: {
      type: String,
      enum: ['draft', 'reviewed', 'approved', 'published'],
      default: 'draft',
    },
    questions: [questionSchema],
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: { type: Date, default: null },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedAt: { type: Date, default: null },
    editHistory: [editHistorySchema],
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

standardQuestionPoolSchema.index({ school: 1, assignment: 1 }, { unique: true });
standardQuestionPoolSchema.index({ school: 1, assignment: 1, status: 1 });
standardQuestionPoolSchema.index({ school: 1, class: 1, subject: 1, standard: 1, status: 1 });
// Ready questions for one skill, from every class in the school.
standardQuestionPoolSchema.index({ school: 1, standard: 1, status: 1 });

standardQuestionPoolSchema.plugin(tenantIsolationPlugin);

const StandardQuestionPool = mongoose.model('StandardQuestionPool', standardQuestionPoolSchema);
export default StandardQuestionPool;
