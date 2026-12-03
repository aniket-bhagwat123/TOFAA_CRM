/** Country codes the mobile boxes offer, and how a stored number splits into code and digits. */
export type PhoneCountry = { code: string; iso: "IN" | "US" | "GB" | "AE" | "SG" | "AU"; name: string; digits: number };

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: "+91", iso: "IN", name: "India", digits: 10 },
  { code: "+1", iso: "US", name: "United States / Canada", digits: 10 },
  { code: "+44", iso: "GB", name: "United Kingdom", digits: 10 },
  { code: "+971", iso: "AE", name: "United Arab Emirates", digits: 9 },
  { code: "+65", iso: "SG", name: "Singapore", digits: 8 },
  { code: "+61", iso: "AU", name: "Australia", digits: 9 },
];
const INDIA = PHONE_COUNTRIES[0];

/** `country` is null for a stored code that is not in the list: the number is then kept whole. */
export function splitPhone(value: string): { country: PhoneCountry | null; number: string } {
  const text = value.replace(/[\s()-]/g, "");
  if (!text.startsWith("+")) return { country: INDIA, number: text };
  const country = [...PHONE_COUNTRIES].sort((a, b) => b.code.length - a.code.length).find((c) => text.startsWith(c.code));
  return country ? { country, number: text.slice(country.code.length) } : { country: null, number: text };
}

/** The value to keep for what was typed or pasted. `bare` leaves an Indian number without +91. */
export function joinPhone(country: PhoneCountry | null, typed: string, bare = false): string {
  // A pasted "+44 7911 123456" switches to its own country.
  if (typed.trim().startsWith("+")) {
    const pasted = splitPhone(typed);
    if (pasted.country && pasted.number) return joinPhone(pasted.country, pasted.number, bare);
  }
  let digits = typed.replace(/\D/g, "");
  if (!country) return digits ? `+${digits.slice(0, 15)}` : "";
  if (country === INDIA && digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === country.digits + 1 && digits.startsWith("0")) digits = digits.slice(1);
  digits = digits.slice(0, country.digits);
  if (!digits) return "";
  return bare && country === INDIA ? digits : `${country.code}${digits}`;
}
