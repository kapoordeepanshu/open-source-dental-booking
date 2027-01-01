// Every date and time is shown in the clinic's time zone, never the visitor's.

const LOCALES: Record<string, string> = { USD: "en-US", CAD: "en-CA", AUD: "en-AU", NZD: "en-NZ", INR: "en-IN", ZAR: "en-ZA" };

export const localeFor = (currency: string) => LOCALES[currency] ?? "en-GB";

export type Zone = { timezone: string; currency: string };

const format = (value: string | Date, zone: Zone, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(localeFor(zone.currency), { timeZone: zone.timezone, ...options }).format(new Date(value));

/** 09:30, or 9:30 am where that is the custom. */
export const showTime = (value: string | Date, zone: Zone) =>
  format(value, zone, { hour: localeFor(zone.currency) === "en-GB" ? "2-digit" : "numeric", minute: "2-digit" });
export const showDay = (value: string | Date, zone: Zone) =>
  format(value, zone, { weekday: "long", day: "numeric", month: "long" });
export const showShortDay = (value: string | Date, zone: Zone) =>
  format(value, zone, { weekday: "short", day: "numeric", month: "short" });
export const showDateTime = (value: string | Date, zone: Zone) => `${showShortDay(value, zone)}, ${showTime(value, zone)}`;

/** The clinic's calendar date for a moment, as YYYY-MM-DD. */
export function dayOf(value: string | Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

/** Minutes since midnight at the clinic. */
export function minutesOf(value: string | Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
  const [hours, minutes] = parts.split(":").map(Number);
  return hours * 60 + minutes;
}

export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** A calendar date on its own, such as "Mon 4 Jan". */
export function showDate(day: string, zone: Zone, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat(localeFor(zone.currency), { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`));
}

/** The moment when clocks at the clinic show this date and time. */
export function clinicMoment(day: string, time: string, timezone: string) {
  const wanted = Date.parse(`${day}T${time.slice(0, 5)}:00Z`);
  let guess = wanted;
  // Twice, because the first correction can cross a clock change.
  for (let i = 0; i < 2; i++) {
    const shown = Date.parse(`${dayOf(new Date(guess), timezone)}T00:00:00Z`) + minutesOf(new Date(guess), timezone) * 60_000;
    guess += wanted - shown;
  }
  return new Date(guess);
}

export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export function showPrice(cents: number | null, zone: Zone) {
  if (cents === null) return "Price on request";
  return new Intl.NumberFormat(localeFor(zone.currency), {
    style: "currency",
    currency: zone.currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function showMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} hr ${minutes % 60} min` : `${hours} hr`;
}
