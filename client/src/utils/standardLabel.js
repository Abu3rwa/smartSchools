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

/** The skill in words, for students: they never see the standard's code. */
export const formatStandardName = (standard) => {
  const code = String(standard?.code ?? '').trim().toLowerCase();
  const words = [standard?.description, standard?.name].map((text) => String(text ?? '').trim());
  return words.find((text) => text && text.toLowerCase() !== code) || '';
};
