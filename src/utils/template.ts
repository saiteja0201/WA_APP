/** Replace {name}, {offer}, {anything} using the customer's fields. Unknown keys become empty. */
export function renderTemplate(body: string, vars: Record<string, unknown>): string {
  return body
    .replace(/\{\s*([a-zA-Z0-9_]+)\s*\}/g, (_, key: string) => {
      const v = vars[key.toLowerCase()] ?? vars[key];
      return v === undefined || v === null ? "" : String(v);
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export const OPT_OUT_FOOTER = "\n\nReply STOP to opt out.";
