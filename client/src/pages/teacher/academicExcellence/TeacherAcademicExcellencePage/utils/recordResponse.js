const sortIdsKey = (ids = []) => [...ids].map(String).sort().join(',');

const dateOnly = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

/**
 * Saves a response to one standard. An open round with the same decision and
 * students is reused, whichever unit it is in; otherwise a new one is saved in
 * `unitKey`, the standard's home unit. `created` says which of the two happened.
 */
export const recordResponse = async ({
  service, cycles, classId, subjectId, academicYear, unitKey, standard, summary, decision, studentIds, note, followUpDate
}) => {
  const targetIds = Array.isArray(studentIds) ? studentIds : (summary?.notYetStudentIds || []);
  const targetKey = sortIdsKey(targetIds);
  const targetDecision = decision
    || (summary?.decision && summary.decision !== 'none' ? summary.decision : null);
  const trimmedNote = String(note || '').trim();
  const targetFollowUp = dateOnly(followUpDate);

  const existing = (Array.isArray(cycles) ? cycles : []).find((cycle) => (
    String(cycle.standardId) === String(standard.id)
    && cycle.status === 'open'
    && String(cycle.decision) === String(targetDecision)
    && sortIdsKey(cycle.studentIds) === targetKey
  ));
  if (existing) {
    // A note or follow-up date typed on an existing round is saved onto that
    // round instead of silently dropping out of the decision record.
    const noteChanged = trimmedNote !== String(existing.decisionNote || '');
    const dateChanged = targetFollowUp !== dateOnly(existing.followUpDate);
    if (!noteChanged && !dateChanged) return { cycle: existing, created: false };
    // A failure here must surface to the caller, never report the round as
    // saved with the note silently dropped.
    const updated = await service.updateReteachCycle({
      cycleId: existing.id,
      note: trimmedNote,
      followUpDate: targetFollowUp || null
    });
    return {
      cycle: {
        ...existing,
        ...(updated || {}),
        decisionNote: updated?.decisionNote ?? trimmedNote,
        followUpDate: updated?.followUpDate ?? (targetFollowUp || null)
      },
      created: false
    };
  }

  if (!unitKey) throw new Error('This standard is in no unit');
  const cycle = await service.createReteachCycle({
    classId,
    subjectId,
    academicYear,
    payload: {
      unitKey,
      standardId: standard.id,
      decision: targetDecision || undefined,
      note: trimmedNote || undefined,
      followUpDate: targetFollowUp || undefined,
      studentIds: targetIds
    }
  });
  return { cycle, created: true };
};
