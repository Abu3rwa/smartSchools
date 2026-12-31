import PlpEvidence from '../models/PlpEvidence.js';
import PlpMonthConfig from '../models/PlpMonthConfig.js';
import PlpTraitConfig from '../models/PlpTraitConfig.js';
import { PROBLEM_NOTE_TYPE } from './plpNoteRules.js';
import { generateActivities, resolveLevel } from './plpObservationRecordService.js';

// What one note does to its PLP record: the note count, the trait points and
// the award mark. A problem is counted as a note but never adds points.

export const SCORE_SLOT_BY_ORDER = ['coreTrait', 'secondaryTrait1', 'secondaryTrait2', 'secondaryTrait3'];
export const EVIDENCE_SCORE_DELTA = 1;
export const normalizeThemeCode = (value) => String(value || '').trim().toLowerCase();
export const resolveScoreFieldFromThemeTraits = (themeTraits = [], traitId) => {
    const idx = themeTraits.findIndex((trait) => String(trait._id) === String(traitId));
    if (idx < 0 || idx >= SCORE_SLOT_BY_ORDER.length) return null;
    return SCORE_SLOT_BY_ORDER[idx] || null;
};

export const applyScoreDelta = ({ record, scoreField, delta }) => {
    if (!record || !scoreField || !Number.isFinite(delta) || delta === 0) return false;
    const current = Number(record?.scores?.[scoreField] || 0);
    const next = Math.max(0, current + delta);
    if (next === current) return false;
    if (!record.scores) record.scores = {};
    record.scores[scoreField] = next;
    return true;
};

export const recomputeRecordScores = ({ record, config }) => {
    const weighted = computeCountBasedWeightedScore(record.scores || {}, config?.weights || { coreTrait: 60, secondaryTrait1: 15, secondaryTrait2: 15, secondaryTrait3: 10 });
    const level = resolveLevel(weighted);
    record.weightedScore = weighted;
    record.level = level;
    record.recommendedActivities = generateActivities(record.theme, level);
};

export const getThemeTraits = async ({ schoolId, themeCode }) => {
    const normalizedTheme = normalizeThemeCode(themeCode);
    if (!normalizedTheme) return [];
    return PlpTraitConfig.find({ school: schoolId, isActive: true, themeCode: normalizedTheme })
        .select('_id displayOrder code')
        .sort({ displayOrder: 1, code: 1 })
        .lean();
};

export const resolveMinEvidenceCount = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
};

const countSpotlightTraitEvidenceForRecord = async ({ schoolId, recordId, spotlightTraitId }) => {
    if (!spotlightTraitId) return 0;
    return PlpEvidence.countDocuments({
        school: schoolId,
        plpRecord: recordId,
        traitId: spotlightTraitId,
        type: { $ne: PROBLEM_NOTE_TYPE },
    });
};

export const recomputeAwardCandidateForRecord = async ({ record, config, schoolId }) => {
    if (!record) return false;
    const spotlightTraitId = config?.secondaryTrait || null;
    if (!spotlightTraitId) {
        record.awardCandidate = false;
        return false;
    }
    const spotlightEvidenceCount = await countSpotlightTraitEvidenceForRecord({
        schoolId,
        recordId: record._id,
        spotlightTraitId,
    });
    const eligible = spotlightEvidenceCount >= resolveMinEvidenceCount(config?.minEvidenceCount);
    record.awardCandidate = eligible;
    return eligible;
};

const computeCountBasedWeightedScore = (scores = {}, weights = {}) => {
    const safeWeights = weights || { coreTrait: 60, secondaryTrait1: 15, secondaryTrait2: 15, secondaryTrait3: 10 };
    const total = Number(safeWeights.coreTrait || 0) + Number(safeWeights.secondaryTrait1 || 0) + Number(safeWeights.secondaryTrait2 || 0) + Number(safeWeights.secondaryTrait3 || 0);
    if (total <= 0) return 0;
    const raw = (
        Number(scores.coreTrait || 0) * Number(safeWeights.coreTrait || 0) +
        Number(scores.secondaryTrait1 || 0) * Number(safeWeights.secondaryTrait1 || 0) +
        Number(scores.secondaryTrait2 || 0) * Number(safeWeights.secondaryTrait2 || 0) +
        Number(scores.secondaryTrait3 || 0) * Number(safeWeights.secondaryTrait3 || 0)
    ) / total;
    return Math.round(raw * 10) / 10;
};


/** Notes saved before this rule have no mark; they always added their point. */
export const addsPoint = (note) => Boolean(note?.traitId)
    && (note.countedInScore ?? true) === true;

/**
 * Moves the record from `before` to `after` (either may be missing: a new note
 * or a deleted one) and saves it.
 */
export const applyNoteChange = async ({ schoolId, record, before = null, after = null }) => {
    const [config, themeTraits] = await Promise.all([
        PlpMonthConfig.findOne({ school: schoolId, academicYear: record.academicYear, month: record.month }).lean(),
        getThemeTraits({ schoolId, themeCode: record.theme }),
    ]);
    const countChange = (after ? 1 : 0) - (before ? 1 : 0);
    record.evidenceCount = Math.max(0, (record.evidenceCount || 0) + countChange);

    let scoreChanged = false;
    for (const [note, delta] of [[before, -EVIDENCE_SCORE_DELTA], [after, EVIDENCE_SCORE_DELTA]]) {
        if (!addsPoint(note)) continue;
        const scoreField = resolveScoreFieldFromThemeTraits(themeTraits, note.traitId);
        if (applyScoreDelta({ record, scoreField, delta })) scoreChanged = true;
    }
    if (scoreChanged) recomputeRecordScores({ record, config });
    await recomputeAwardCandidateForRecord({ record, config, schoolId });
    await record.save();
};
