/** Approximate zone from country. Multi-zone countries use a central zone. */
const ZONES: Readonly<Record<string, string>> = {
  IN: 'Asia/Kolkata', JP: 'Asia/Tokyo', GB: 'Europe/London', DE: 'Europe/Berlin', SG: 'Asia/Singapore',
  US: 'America/Chicago', CA: 'America/Winnipeg', BR: 'America/Sao_Paulo', AU: 'Australia/Adelaide',
};
export const zoneForCountry = (iso: string): string => (Object.hasOwn(ZONES, iso) ? ZONES[iso]! : 'UTC');
export function localHour(zone: string, at: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(at));
}
