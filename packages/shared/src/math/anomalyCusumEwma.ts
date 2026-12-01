export interface AnomalyBaselineState {
  ewmaMean: number;
  ewmaVariance: number;
  cusumPos: number;
  cusumNeg: number;
  sampleCount: number;
}
export type AnomalyType = 'NONE' | 'OBSESSION_STREAK' | 'HABIT_BREAK';
export interface AnomalyResult {
  nextState: AnomalyBaselineState;
  zScore: number;
  anomalyType: AnomalyType;
  anomalyScore: number;
}
export const PARAMS = { alpha: 0.15, slackK: 0.5, cusumH: 4, spikeZ: 2.5, warmup: 5, winsorZ: 3 } as const;
export const EMPTY_BASELINE: AnomalyBaselineState = { ewmaMean: 0, ewmaVariance: 0, cusumPos: 0, cusumNeg: 0, sampleCount: 0 };

/** Counts have variance near their mean, so a steady user never gets a near-zero denominator. */
export const varianceFloor = (mean: number): number => Math.max(0.25, 0.25 * mean);

/** O(1) EWMA and two-sided CUSUM. Departures from the charter sample: ADR 0001, row 5. */
export function evaluateBehavioralAnomaly(s: AnomalyBaselineState, observation: number): AnomalyResult {
  if (!Number.isFinite(observation) || observation < 0) throw new RangeError('observation must be finite and non-negative');
  const p = PARAMS;
  const sd = Math.sqrt(Math.max(s.ewmaVariance, varianceFloor(s.ewmaMean)));
  const warm = s.sampleCount >= p.warmup;
  const z = warm ? (observation - s.ewmaMean) / sd : 0;
  const pos = warm ? Math.max(0, s.cusumPos + z - p.slackK) : 0;
  const neg = warm ? Math.max(0, s.cusumNeg - z - p.slackK) : 0;

  let anomalyType: AnomalyType = 'NONE';
  let anomalyScore = 0;
  if (z >= p.spikeZ) {
    anomalyType = 'OBSESSION_STREAK';
    anomalyScore = z;
  } else if (pos >= p.cusumH || neg >= p.cusumH) {
    anomalyType = 'HABIT_BREAK';
    anomalyScore = Math.max(pos, neg);
  }

  const bound = p.winsorZ * sd;
  const clipped = warm ? Math.min(s.ewmaMean + bound, Math.max(s.ewmaMean - bound, observation)) : observation;
  const first = s.sampleCount === 0;
  const delta = clipped - s.ewmaMean;
  const fired = anomalyType !== 'NONE';
  return {
    nextState: {
      ewmaMean: first ? observation : s.ewmaMean + p.alpha * delta,
      ewmaVariance: first ? 0 : (1 - p.alpha) * (s.ewmaVariance + p.alpha * delta * delta),
      cusumPos: fired ? 0 : pos,
      cusumNeg: fired ? 0 : neg,
      sampleCount: s.sampleCount + 1,
    },
    zScore: z,
    anomalyType,
    anomalyScore,
  };
}
