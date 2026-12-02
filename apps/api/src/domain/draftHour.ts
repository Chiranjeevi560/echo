import { localHour } from '../../../../packages/shared/src/privacy/circadianZone.ts';

/** Drafts open at 9 PM in a person's own time zone, measured at one instant (the request's clock). */
export const DRAFT_HOUR = 21;
export const isDraftHour = (zone: string, at: Date): boolean => localHour(zone, at) >= DRAFT_HOUR;
