export const formatStandardLabel = (standardOrCode, name, description) => {
  let code = null;
  let desc = null;

  if (standardOrCode && typeof standardOrCode === 'object') {
    code = standardOrCode.code ?? null;
    desc =
      standardOrCode.description ??
      standardOrCode.name ??
      null;
  } else {
    code = standardOrCode ?? null;
    desc = description ?? name ?? null;
  }

  const normalizedCode = typeof code === 'string' ? code.trim().toLowerCase() : '';
  const normalizedDesc = typeof desc === 'string' ? desc.trim().toLowerCase() : '';
  if (normalizedCode && normalizedDesc && normalizedCode === normalizedDesc) {
    desc = null;
  }

  if (code && desc) {
    return `${code} : ${desc}`;
  }

  if (code) return code;
  if (desc) return desc;
  return '';
};

/** "ELA.5.L.1.A · Conjunctions", for a list of chosen standards. */
export const formatStandardTitle = ({ code, name, description } = {}) => {
  const parts = [code, name || description].map((text) => String(text ?? '').trim()).filter(Boolean);
  return [...new Set(parts)].join(' · ');
};

const trimmed = (text) => String(text ?? '').trim();

/**
 * The short skill name, for students. They never see the standard's code or its
 * long official description, so a standard with only a code shows nothing.
 */
export const formatStandardName = (standard) => {
  const name = trimmed(standard?.name);
  return name.toLowerCase() === trimmed(standard?.code).toLowerCase() ? '' : name;
};

/** An assignment title for students: the standard's code is left out of it. */
export const formatStudentTitle = (title, standard) => {
  const text = trimmed(title);
  const code = trimmed(standard?.code);
  const position = code.length >= 4 ? text.toLowerCase().indexOf(code.toLowerCase()) : -1;
  if (position < 0) return text;
  return `${text.slice(0, position)} ${text.slice(position + code.length)}`
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,.·|–—-]+|[\s:;,·|–—-]+$/g, '');
};

/** The skill to show under a title, or nothing when the title already says it. */
export const formatSkillUnderTitle = (title, standard) => {
  const name = formatStandardName(standard);
  return trimmed(title).toLowerCase().includes(name.toLowerCase()) ? '' : name;
};
