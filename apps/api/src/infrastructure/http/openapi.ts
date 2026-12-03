import type { FastifyInstance, RouteOptions } from 'fastify';
import { ERRORS } from '../../../../../packages/shared/src/contracts/errors.ts';

/** OpenAPI 3.1, generated from the routes' own JSON schemas (D01-07). `npm run openapi -- --check` fails when the
 *  routes change and docs/openapi.v1.json was not regenerated, so every contract change shows up in review. */
export interface RouteInfo { method: string; url: string; schema?: RouteOptions['schema']; config?: Record<string, unknown> }
export const collectRoutes = (app: FastifyInstance): RouteInfo[] => {
  const list: RouteInfo[] = [];
  app.addHook('onRoute', (r) => { for (const m of [r.method].flat()) if (m !== 'HEAD') list.push({ method: m, url: r.url, schema: r.schema, config: r.config as Record<string, unknown> }); });
  return list;
};
const ERROR = { type: 'object', required: ['error', 'message'], additionalProperties: true,
  properties: { error: { type: 'string', enum: Object.keys(ERRORS) }, message: { type: 'string' },
    reason: { type: 'string', enum: ['ACCOUNT_DELETED'], description: 'On a 401 SIGN_IN: the session ended because its account was deleted (ADR 0012).' } } };

export function openApiDocument(routes: readonly RouteInfo[]): object {
  const paths: Record<string, Record<string, object>> = {};
  for (const r of [...routes].filter((x) => x.url.startsWith('/v1/') || x.url.startsWith('/.well-known/') || ['/healthz', '/readyz'].includes(x.url))
    .sort((a, b) => a.url.localeCompare(b.url) || a.method.localeCompare(b.method))) {
    const path = r.url.replace(/:(\w+)/g, '{$1}');
    const s = (r.schema ?? {}) as { params?: { properties?: Record<string, object> }; querystring?: { properties?: Record<string, object>; required?: string[] }; body?: object };
    const params = [
      ...Object.entries(s.params?.properties ?? {}).map(([name, schema]) => ({ name, in: 'path', required: true, schema })),
      ...Object.entries(s.querystring?.properties ?? {}).map(([name, schema]) => ({ name, in: 'query', required: Boolean(s.querystring?.required?.includes(name)), schema })),
    ];
    const c = r.config ?? {};
    const op: Record<string, unknown> = {
      operationId: `${r.method.toLowerCase()}${path.replace(/[^A-Za-z0-9]+(.)?/g, (_m, ch: string | undefined) => (ch ?? '').toUpperCase())}`,
      ...(params.length ? { parameters: params } : {}),
      ...(s.body ? { requestBody: { required: true, content: { 'application/json': { schema: s.body } } } } : {}),
      ...(c.public ? { security: [] } : {}),
      ...(c.stepUp ? { 'x-step-up': true } : {}),
      ...(c.rate ? { 'x-rate-class': c.rate } : {}),
      ...(['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) && !c.public && c.idempotent !== false
        ? { 'x-idempotency': 'Send Idempotency-Key (16 to 64 of A-Z a-z 0-9 _ -) to make retries safe for 24 hours.' } : {}),
      responses: { '2XX': { description: 'Success' }, default: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    };
    (paths[path] ??= {})[r.method.toLowerCase()] = op;
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Echo API', version: '1', description: 'All routes are under /v1, which is permanent (ADR 0006). Deprecated routes send Deprecation, Sunset and Link headers.' },
    servers: [{ url: 'https://api.echo.app' }],
    components: { schemas: { Error: ERROR }, securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: '__Host-echo' }, bearer: { type: 'http', scheme: 'bearer' } } },
    security: [{ session: [] }, { bearer: [] }],
    paths,
  };
}
