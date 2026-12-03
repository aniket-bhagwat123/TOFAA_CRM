// PIN code <-> city and state, from public/pincodes.json (India Post directory, see scripts/build-pincodes.py in Gifting OS).
export type PinData = { places: [string, string][]; pins: Record<string, [number, string]> };
export type PinFill = { pin: string; state: string; city?: string };

const OLD_NAMES: Record<string, string> = { bangalore: "bengaluru", bombay: "mumbai", calcutta: "kolkata", madras: "chennai", gurgaon: "gurugram" };
const cityName = (district: string) => district.replace(/ (Urban|Suburban)$/, "");

/** What a typed PIN fills in. `city` is left out when the box holds a town or locality the person typed themselves. */
export function fillFor(data: PinData, pin: string, typedCity: string): PinFill | null {
  const found = data.pins[pin];
  if (!found) return null;
  const [district, state] = data.places[found[0]];
  const typed = typedCity.trim().toLowerCase();
  const own = !!typed && !data.places.some(([d]) => d.toLowerCase() === typed || cityName(d).toLowerCase() === typed);
  return own ? { pin, state } : { pin, state, city: cityName(district) };
}

/** The PIN codes of a city (a district, or an area), narrowed by the digits typed so far. */
export function pinsFor(data: PinData, city: string, typedPin = ""): Array<{ pin: string; area: string }> {
  const typed = city.trim().toLowerCase();
  const want = OLD_NAMES[typed] ?? typed;
  if (want.length < 3) return [];
  const named = (text: string) => text.toLowerCase().startsWith(want);
  return Object.entries(data.pins)
    .filter(([pin, [place, area]]) => pin.startsWith(typedPin) && (named(data.places[place][0]) || named(area)))
    .map(([pin, [, area]]) => ({ pin, area }))
    .sort((a, b) => a.pin.localeCompare(b.pin));
}

let cached: Promise<PinData | null> | undefined;
/** Fetched once, only when an address box is used. Without it the form simply works as before. */
export function loadPinData(): Promise<PinData | null> {
  cached ??= fetch("/pincodes.json")
    .then((response) => (response.ok ? (response.json() as Promise<PinData>) : Promise.reject(new Error("no PIN list"))))
    .catch(() => { cached = undefined; return null; });
  return cached;
}
