const WIRE_TYPE_ALIASES = { mcq: "multiple_choice", fill_blank: "fill_in_blank" };

export const normalizeWireType = (type) => WIRE_TYPE_ALIASES[type] || type;

const clean = (value) => String(value ?? "").trim();
const rows = (value) => (Array.isArray(value) ? value : []);

export const encodeMultiSelectResponse = (ids) => [...new Set(rows(ids).map(clean).filter(Boolean))].join("|");

export const encodeMatchingResponse = (lefts, selections) => rows(lefts)
  .map((left) => ({ left, right: clean(selections?.[left]) }))
  .filter((pair) => pair.left && pair.right)
  .map((pair) => `${pair.left}::${pair.right}`)
  .join("|");

export const encodeOrderingResponse = (ids) => rows(ids).map(clean).filter(Boolean).join(">");

export const toggleId = (list, id) => (list.includes(id)
  ? list.filter((entry) => entry !== id)
  : [...list, id]);

export const moveItem = (list, from, to) => {
  if (from === to || from < 0 || from >= list.length) return [...list];
  const target = Math.max(0, Math.min(list.length - 1, to));
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(target, 0, entry);
  return next;
};

/** The matched rows of an answer, as a Map of left -> right. Cleared rows are left out. */
export const matchSelections = (answer) => new Map(Object.entries(answer || {}).filter(([, right]) => clean(right)));

export const matchingComplete = (lefts, selections) => rows(lefts).length > 0
  && lefts.every((left) => clean(selections?.[left]));

export const expectedTextFor = (item, expected) => {
  const value = String(expected ?? "");
  if (normalizeWireType(item?.type) === "multiple_choice") {
    return (item?.options || []).find((option) => option.id === value)?.text || value;
  }
  return value;
};

/** The student's answer in words, to read again. */
export const describeAnswer = (item, answer) => {
  const type = normalizeWireType(item?.type);
  if (type === "multiple_select") return rows(item.options).filter((option) => rows(answer).includes(option.id)).map((option) => option.text).join("\n");
  if (type === "matching") return rows(item.matchingLefts).map((left) => `${left} → ${clean(answer?.[left])}`).join("\n");
  if (type === "ordering") {
    const words = new Map(rows(item.orderingItems).map((entry) => [entry.id, entry.text]));
    return rows(answer).map((entry, index) => `${index + 1}. ${words.get(entry) || ""}`).join("\n");
  }
  return clean(answer);
};

/** The answer a question starts with, before the student does anything. */
export const emptyAnswer = (item) => {
  const type = normalizeWireType(item?.type);
  if (type === "multiple_select") return [];
  if (type === "matching") return {};
  if (type === "ordering") return rows(item?.orderingItems).map((entry) => entry.id);
  return "";
};

export const answerIsReady = (item, answer) => {
  const type = normalizeWireType(item?.type);
  if (type === "matching") return matchingComplete(item.matchingLefts, answer);
  if (Array.isArray(answer)) return answer.length > 0;
  return clean(answer) !== "";
};

export const encodeAnswer = (item, answer) => {
  const type = normalizeWireType(item?.type);
  if (type === "multiple_select") return encodeMultiSelectResponse(answer);
  if (type === "matching") return encodeMatchingResponse(item.matchingLefts, answer);
  if (type === "ordering") return encodeOrderingResponse(answer);
  return clean(answer);
};
