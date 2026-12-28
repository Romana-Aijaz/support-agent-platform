const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Masks every email in free text except the given staff and store addresses. */
export function maskEmails(text: string, readable: ReadonlySet<string> = new Set()): string {
  return text.replace(EMAIL, (email) => {
    if (readable.has(email.toLowerCase())) return email;
    return `${email[0]}•••${email.slice(email.indexOf("@"))}`;
  });
}
