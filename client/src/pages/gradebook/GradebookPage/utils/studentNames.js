// Parts that open a longer name and mean nothing alone: "Abdul Rahman", "Al Harbi".
const LEADING_PARTS = new Set([
    'abd', 'abdul', 'abdel', 'abu', 'abou', 'al', 'el', 'ben', 'bin', 'ibn', 'bint', 'umm',
    'de', 'del', 'van', 'von', 'der',
    'عبد', 'أبو', 'ابو', 'أبا', 'بن', 'ابن', 'بنت', 'أم', 'آل', 'ال'
]);

// "Nour Al Din" is one first name, so the ending stays with the word before it.
const CLOSING_PART = /^(?:(?:al|el)[ -]?(?:din|deen)|ال ?دين)$/i;

const groupNameParts = (fullName) => {
    const groups = [];
    let leading = [];
    for (const word of fullName.split(' ')) {
        leading.push(word);
        if (LEADING_PARTS.has(word.toLowerCase())) continue;
        const group = leading.join(' ');
        leading = [];
        if (groups.length > 0 && CLOSING_PART.test(group)) groups[groups.length - 1] += ` ${group}`;
        else groups.push(group);
    }
    if (leading.length > 0) groups.push(leading.join(' '));
    return groups;
};

export const getStudentFullName = (student) =>
    `${student?.firstName || ''} ${student?.lastName || ''}`.replace(/\s+/g, ' ').trim();

/** First and last name only: "Abdulilah Hasan Musa" becomes "Abdulilah Musa". */
export const shortenStudentName = (fullName) => {
    const groups = groupNameParts(fullName);
    return groups.length > 2 ? `${groups[0]} ${groups[groups.length - 1]}` : fullName;
};

/** Student id to grid name. Students who would look the same keep their full names. */
export const buildStudentDisplayNames = (students = []) => {
    const shortNames = students.map((student) => shortenStudentName(getStudentFullName(student)));
    const uses = new Map();
    for (const name of shortNames) {
        const key = name.toLowerCase();
        uses.set(key, (uses.get(key) || 0) + 1);
    }
    return new Map(students.map((student, index) => [
        student._id,
        uses.get(shortNames[index].toLowerCase()) > 1 ? getStudentFullName(student) : shortNames[index]
    ]));
};
