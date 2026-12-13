/** Normalise to digits with country code. Bare 10-digit numbers get India's 91. */
export function normalizePhone(raw: string, defaultCountry = "91"): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = defaultCountry + d;
  if (d.length < 11 || d.length > 15) return null;
  return d;
}
