/** Every feature flag, on unless the database turns it off (D01-11, ADR 0015). A flag is a kill switch; it never
 *  stands in for consent, which every feature still needs (ADR 0003). An unknown name in the database is ignored; a
 *  flag with no row reads as on. */
export const FLAGS = ['FF_ADS_SERVING', 'FF_ADS_AUDIENCES', 'FF_ADS_RETARGETING', 'FF_ADS_PARTNER_EXCHANGE', 'FF_TASTE_TWIN', 'FF_CULTURE_RADAR'] as const;
export type Flag = typeof FLAGS[number];
export type FlagState = Readonly<Record<Flag, boolean>>;
export const flagState = (rows: readonly { name: string; enabled: boolean }[]): FlagState => {
  const off = new Set(rows.filter((r) => r.enabled === false).map((r) => r.name));
  return Object.fromEntries(FLAGS.map((f) => [f, !off.has(f)])) as FlagState;
};
