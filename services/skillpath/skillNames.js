// What a student reads for a standard: its plain name, never its code.
import { showsCode, withoutCode } from '../../utils/questionQuality.js';

const MAX = 80;
const short = (value) => {
    const sentence = String(value || '').split(/(?<=[.!?])\s/)[0].replace(/[.]+$/, '').trim();
    if (sentence.length <= MAX) return sentence;
    return `${sentence.slice(0, MAX).replace(/\s+\S*$/, '')}…`;
};

/** An empty name means the page shows its own "Skill 3" instead. */
export const studentSkillName = (standard) => {
    for (const value of [standard?.name, standard?.description]) {
        const plain = short(withoutCode(value, standard?.code));
        if (plain && !showsCode(plain, standard?.code)) return plain;
    }
    return '';
};
