/** Every feature flag, off unless the database says otherwise (D01-11). Ads and Taste Twin stay off until the owner
 *  turns them on (ADR 0003). An unknown name in the database is ignored; a missing one reads as off. */
export const FLAGS = ['FF_ADS_SERVING', 'FF_ADS_AUDIENCES', 'FF_ADS_RETARGETING', 'FF_ADS_PARTNER_EXCHANGE', 'FF_TASTE_TWIN', 'FF_CULTURE_RADAR'] as const;
export type Flag = typeof FLAGS[number];
export type FlagState = Readonly<Record<Flag, boolean>>;
export const flagState = (rows: readonly { name: string; enabled: boolean }[]): FlagState => {
  const on = new Set(rows.filter((r) => r.enabled === true).map((r) => r.name));
  return Object.fromEntries(FLAGS.map((f) => [f, on.has(f)])) as FlagState;
};
