const shortId = (id) => String(id || '').slice(-4);

/**
 * Class dropdown entries. Two class records can share a name, so colliding
 * labels gain the academic year and, if that still collides, the end of the
 * class id. Unique names keep their plain label.
 */
export const filterClassPairsByYear = (pairs = [], academicYear = '') => {
  if (!academicYear) return pairs || [];
  return (pairs || []).filter((pair) => pair.academicYear === academicYear);
};

export const buildClassOptions = (pairs = []) => {
  const byId = new Map();
  for (const pair of pairs || []) {
    if (!pair?.classId || byId.has(pair.classId)) continue;
    byId.set(pair.classId, {
      id: pair.classId,
      name: pair.className || pair.classId,
      academicYear: pair.academicYear || ''
    });
  }

  const options = [...byId.values()];
  const nameCounts = new Map();
  options.forEach((option) => {
    nameCounts.set(option.name, (nameCounts.get(option.name) || 0) + 1);
  });

  const withYear = options.map((option) => ({
    ...option,
    label: (nameCounts.get(option.name) || 0) > 1 && option.academicYear
      ? `${option.name} · ${option.academicYear}`
      : option.name
  }));

  const labelCounts = new Map();
  withYear.forEach((option) => {
    labelCounts.set(option.label, (labelCounts.get(option.label) || 0) + 1);
  });

  return withYear.map(({ id, name, label }) => ({
    id,
    name,
    label: (labelCounts.get(label) || 0) > 1 ? `${label} · …${shortId(id)}` : label
  }));
};
