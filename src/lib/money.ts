/** Money is a whole number of minor units (cents) plus a currency code. JPY has no cents; every other supported currency has two decimals. */
const DECIMALS: Record<string, number> = { JPY: 0 };
export const digits = (currency: string) => DECIMALS[currency] ?? 2;
export const toMinor = (amount: number, currency: string) => Math.round(amount * 10 ** digits(currency));
export const fromMinor = (minor: number, currency: string) => minor / 10 ** digits(currency);
export function money(minor: number, currency: string) {
  const n = fromMinor(minor, currency), d = Number.isInteger(n) ? 0 : digits(currency);
  return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}
/** The commission is rounded and the teacher gets the rest, so the two always add up to the price. */
export function split(priceMinor: number, commissionBps: number) {
  const commission = Math.round((priceMinor * commissionBps) / 10000);
  return { commission, teacher: priceMinor - commission };
}
