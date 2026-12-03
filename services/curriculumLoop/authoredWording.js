/**
 * One place for "is this answer an authored choice, or the student's own
 * wording?" Both the misconception summary and the support-prompt builder use
 * it so a chosen option is forwarded by its authored text, while anything the
 * student typed is only ever counted.
 */

const toText = (value) => String(value ?? '').trim();

export const normalizeAuthoredOptions = (options) => (Array.isArray(options) ? options : [])
    .map((option) => ({ label: toText(option?.label), text: toText(option?.text) }))
    .filter((option) => option.label || option.text);

/**
 * A chosen answer is forwarded only when it matches an authored option (label
 * or text). Anything else is a student's own wording and is counted but never
 * forwarded to a model.
 */
export const authoredChoice = (options, answer) => {
    const value = toText(answer);
    if (!value) return null;
    const byLabel = options.find((option) => option.label && option.label === value);
    if (byLabel) return toText(byLabel.text) || byLabel.label;
    const byText = options.find((option) => option.text && option.text === value);
    if (byText) return byText.text;
    return null;
};
