import { DateTime, IANAZone } from "luxon";
export const validZone = (z: string) => IANAZone.isValidZone(z);
export const city = (zone: string) => zone.split("/").pop()!.replaceAll("_", " ");
export const at = (d: Date, zone: string) => DateTime.fromJSDate(d, { zone }).setLocale("en-GB");
export const when = (d: Date, zone: string) => `${at(d, zone).toFormat("ccc d LLL, HH:mm")} (${city(zone)})`;
/** Reads a date and time typed in the person's own timezone. */
export function fromLocal(value: string, zone: string) {
  const d = DateTime.fromISO(value, { zone });
  return d.isValid ? d.toJSDate() : null;
}
