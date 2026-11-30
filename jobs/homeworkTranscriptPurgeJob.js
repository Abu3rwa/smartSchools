import process from 'node:process';
import logger from '../utils/logger.js';
import HomeworkHelpSession from '../models/HomeworkHelpSession.js';

export const HOMEWORK_TRANSCRIPT_RETENTION_ENV = 'HOMEWORK_TRANSCRIPT_RETENTION_DAYS';
export const DEFAULT_RETENTION_DAYS = 180;

/** 0 means the school or platform has opted out of the purge. */
export const retentionDays = (env = process.env) => {
  const raw = String(env[HOMEWORK_TRANSCRIPT_RETENTION_ENV] ?? '').trim();
  if (!raw) return DEFAULT_RETENTION_DAYS;
  const days = Number(raw);
  return Number.isFinite(days) && days >= 0 ? Math.floor(days) : DEFAULT_RETENTION_DAYS;
};

/**
 * Drops the words from old homework sessions. Statuses, counts, verdicts and
 * credits stay, so summaries, teacher reads and metrics keep working.
 */
export async function runHomeworkTranscriptPurgeJob({ env = process.env, now = new Date() } = {}) {
  const days = retentionDays(env);
  if (days === 0) {
    logger.info('homework_transcript_purge_skipped', { reason: 'disabled' });
    return { purged: 0, disabled: true };
  }

  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  try {
    const result = await HomeworkHelpSession.updateMany(
      { createdAt: { $lt: cutoff }, purgedAt: null },
      {
        $set: {
          'problems.$[].text': '',
          'messages.$[].text': '',
          purgedAt: now
        }
      }
    );
    const purged = Number(result?.modifiedCount) || 0;
    logger.info('homework_transcript_purge_completed', { days, cutoff, purged });
    return { purged, disabled: false };
  } catch (error) {
    logger.error('homework_transcript_purge_failed', {
      error: error?.message || String(error)
    });
    throw error;
  }
}