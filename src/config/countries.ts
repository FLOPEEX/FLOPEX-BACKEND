/**
 * Countries Flopex supports. A profile's country decides the currency jobs
 * and rates are priced in (no conversion), the phone prefix, distance units
 * and where the map opens when location is unavailable. Add a row to launch
 * somewhere new; the app reads this from GET /countries.
 */
export interface Country {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  currency: string; // ISO 4217
  dialCode: string;
  distanceUnit: "km" | "mi";
  /** Largest city — the map's fallback centre. */
  center: { lat: number; lng: number };
}

const c = (
  code: string,
  name: string,
  currency: string,
  dialCode: string,
  lat: number,
  lng: number,
  distanceUnit: "km" | "mi" = "km",
): Country => ({ code, name, currency, dialCode, distanceUnit, center: { lat, lng } });

export const COUNTRIES: Country[] = [
  // Africa
  c("NG", "Nigeria", "NGN", "+234", 6.4402, 3.4747),
  c("GH", "Ghana", "GHS", "+233", 5.6037, -0.187),
  c("KE", "Kenya", "KES", "+254", -1.2921, 36.8219),
  c("ZA", "South Africa", "ZAR", "+27", -26.2041, 28.0473),
  c("EG", "Egypt", "EGP", "+20", 30.0444, 31.2357),
  c("MA", "Morocco", "MAD", "+212", 33.5731, -7.5898),
  c("SN", "Senegal", "XOF", "+221", 14.7167, -17.4677),
  c("CI", "Côte d’Ivoire", "XOF", "+225", 5.36, -4.0083),
  c("CM", "Cameroon", "XAF", "+237", 4.0511, 9.7679),
  c("UG", "Uganda", "UGX", "+256", 0.3476, 32.5825),
  c("TZ", "Tanzania", "TZS", "+255", -6.7924, 39.2083),
  c("RW", "Rwanda", "RWF", "+250", -1.9441, 30.0619),
  c("ET", "Ethiopia", "ETB", "+251", 8.9806, 38.7578),
  c("ZM", "Zambia", "ZMW", "+260", -15.3875, 28.3228),
  // Americas
  c("US", "United States", "USD", "+1", 40.7128, -74.006, "mi"),
  c("CA", "Canada", "CAD", "+1", 43.6532, -79.3832),
  c("BR", "Brazil", "BRL", "+55", -23.5505, -46.6333),
  c("MX", "Mexico", "MXN", "+52", 19.4326, -99.1332),
  // Europe
  c("GB", "United Kingdom", "GBP", "+44", 51.5072, -0.1276, "mi"),
  c("IE", "Ireland", "EUR", "+353", 53.3498, -6.2603),
  c("FR", "France", "EUR", "+33", 48.8566, 2.3522),
  c("DE", "Germany", "EUR", "+49", 52.52, 13.405),
  c("ES", "Spain", "EUR", "+34", 40.4168, -3.7038),
  c("IT", "Italy", "EUR", "+39", 41.9028, 12.4964),
  c("NL", "Netherlands", "EUR", "+31", 52.3676, 4.9041),
  c("PT", "Portugal", "EUR", "+351", 38.7223, -9.1393),
  c("BE", "Belgium", "EUR", "+32", 50.8503, 4.3517),
  // Middle East & Asia-Pacific
  c("AE", "United Arab Emirates", "AED", "+971", 25.2048, 55.2708),
  c("SA", "Saudi Arabia", "SAR", "+966", 24.7136, 46.6753),
  c("IN", "India", "INR", "+91", 19.076, 72.8777),
  c("PK", "Pakistan", "PKR", "+92", 24.8607, 67.0011),
  c("PH", "Philippines", "PHP", "+63", 14.5995, 120.9842),
  c("AU", "Australia", "AUD", "+61", -33.8688, 151.2093),
  c("NZ", "New Zealand", "NZD", "+64", -36.8485, 174.7633),
];

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));
export const COUNTRY_CODES = COUNTRIES.map((country) => country.code) as [string, ...string[]];

/** The country for a code, falling back to Nigeria (every pre-global profile). */
export function countryFor(code: string | null | undefined): Country {
  return BY_CODE.get(code ?? "") ?? BY_CODE.get("NG")!;
}

/** "₦25,000", "$40", "£30" — whole units, the currency's own symbol. */
export function formatMoney(amount: number | { toString(): string }, currency: string) {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toLocaleString("en", { maximumFractionDigits: 0 })}`;
  }
}
