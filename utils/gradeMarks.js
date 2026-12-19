// One rule for every grade write: marks are a number from 0 up to the
// maximum, and the maximum is above 0. Mongoose's pre('save') check does not
// run for bulkWrite, insertMany or findByIdAndUpdate, so writers call this.

/** Returns '' when the score is valid, otherwise a short reason. */
export const describeInvalidMarks = (marks, maxMarks) => {
    const score = Number(marks);
    const maximum = Number(maxMarks);
    if (marks === null || marks === undefined || marks === '' || !Number.isFinite(score)) {
        return 'Marks must be a number';
    }
    if (!Number.isFinite(maximum) || maximum <= 0) {
        return 'The maximum marks must be more than 0';
    }
    if (score < 0) {
        return 'Marks cannot be negative';
    }
    if (score > maximum) {
        return `Marks (${score}) cannot be more than the maximum (${maximum})`;
    }
    return '';
};
