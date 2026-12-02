import type { FastifyRequest } from 'fastify';
import type { Sql } from '../../application/ports.ts';
import { session, type Deps } from './context.ts';

// Shared pieces for the HTTP controllers in modules/*.
export const idParam = { type: 'object', required: ['id'], properties: { id: { type: 'integer', minimum: 1, maximum: 9007199254740991 } } } as const;
export const int = (maximum: number) => ({ type: 'integer', minimum: 0, maximum });
export const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
/** Every list read is bounded: 50 by default, at most 100, continued with the cursor the last page returned. */
export const PAGE = { type: 'object', additionalProperties: false, properties: { limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, cursor: { type: 'integer', minimum: 0, maximum: 9007199254740991 } } } as const;
export const FEED_PAGE = { ...PAGE, properties: { ...PAGE.properties, cursor: { type: 'string', maxLength: 60, pattern: '^(-?[0-9]+(\\.[0-9]+)?|-Infinity)_[0-9]+$' } } } as const;
export const self = async (c: Sql) => (await c.query('SELECT * FROM app.users')).rows[0]!;
export const isGpc = (r: FastifyRequest): boolean => r.headers['sec-gpc'] === '1';
export const privacyOf = (u: Record<string, unknown>) => ({ ghost: u.ghost_mode, taste: u.taste_consent, ads: u.ads_consent, partner: u.partner_consent, sensitive: u.sensitive_consent });

/** Runs fn as the signed-in person. Every query in a request sees the same instant as the server (app.clock()), so
 *  "today" never differs across midnight. */
export const runner = ({ db, now = () => new Date() }: Deps) =>
  <T>(req: FastifyRequest, fn: (c: Sql, uid: number, at: Date) => Promise<T>, at = now(), readOnly = false) => {
    const u = session(req).userId;
    return db.asUser(u, at, (c) => fn(c, u, at), { readOnly });
  };
