export const cycleLoad = (row = {}) => (Number(row.openReteach) || 0) + (Number(row.openSupport) || 0);

export const rowStatus = (row = {}) => {
  if (row.unavailable) {
    return { tone: "no_evidence", labelKey: "adminSummary.status.unavailable" };
  }
  if (!row.hasEvidence) {
    return { tone: "no_evidence", labelKey: "adminSummary.status.noEvidence" };
  }
  if (cycleLoad(row) > 0) {
    return { tone: "attention", labelKey: "adminSummary.status.supportOpen" };
  }
  return { tone: "on_track", labelKey: "adminSummary.status.onTrack" };
};

export const metPercentText = (row = {}) => {
  const percent = Math.round(Number(row.metPercent) || 0);
  return `${Math.min(100, Math.max(0, percent))}%`;
};

export const hasAnyClasses = (summary) => (summary?.totals?.classes || 0) > 0;
