const HIDDEN = "Hidden";
const SECRET_KEY = /token|secret|password|card|cvc|cvv|iban/i;
const SECRET_VALUE = /\b(?:tok|pm|pi|src|card|sk|pk|shpat|shpca)_\w+/gi;
const EMAIL = /([A-Z0-9])[A-Z0-9._%+-]*(@[A-Z0-9.-]+\.[A-Z]{2,})/gi;

/** For free text, such as a log summary. */
export const safeText = (text: string): string => text.replace(SECRET_VALUE, HIDDEN).replace(EMAIL, "$1•••$2");

/**
 * The API already redacts tool arguments. This is a second check at the last moment, so a mistake there
 * still cannot put a payment token or a full customer email on screen.
 */
export const safeArg = (key: string, value: string | number | boolean): string | number | boolean => {
  if (SECRET_KEY.test(key)) return HIDDEN;
  return typeof value === "string" ? safeText(value) : value;
};
