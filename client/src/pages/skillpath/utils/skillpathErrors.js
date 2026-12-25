/** Words for a refusal, from its code and never from the server's English. */
export const skillpathError = (t, i18n, error, fallback = "errors.generic") => {
  const code = error?.response?.data?.code || error?.code;
  const key = `errors.codes.${code}`;
  return code && i18n.exists(key, { ns: "skillpath" }) ? t(key) : t(fallback);
};
