import type { FastifyInstance } from 'fastify';
import { TERMS_VERSION } from '../../../../../packages/shared/src/contracts/api.ts';
import type { DemoActor, DemoWorld } from '../../application/ports.ts';
import { DEMO_ZONE, type DemoAt } from '../../domain/demo.ts';
import { body, hash, HttpError, secret, type Deps } from '../../infrastructure/http/context.ts';

/** Local demo mode only: registered when the server was started with it (main.ts refuses it anywhere but a
 *  developer's machine). The "Before 9 PM / At 9 PM" switch, and the sample world that greets each new account. */
export function demoRoutes(app: FastifyInstance, deps: Deps): void {
  const demo = deps.demo;
  if (!demo) return;
  app.put<{ Body: { at: DemoAt } }>('/v1/demo/clock', { schema: { body: body(['at'], { at: { enum: ['before', 'at'] } }) } }, async (req) => {
    demo.clock.set(req.body.at);
    return { at: demo.clock.at };
  });
}

/** The sample people act through the real API, each on their own phone session, so every rule (row-level security,
 *  consent, Ghost Mode, the circle) applies to the sample data exactly as to real data. */
export function demoWorld(app: FastifyInstance, deps: Deps): DemoWorld {
  const actor = (token: string): DemoActor => ({
    async call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, b?: object) {
      const r = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(b ? { payload: b } : {}) });
      if (r.statusCode >= 400) throw new HttpError(500, 'INTERNAL', { demo: `${method} ${url}: ${r.statusCode} ${r.body}` });
      return r.json() as T;
    },
  });
  const session = async (userId: number) => {
    const token = secret();
    await deps.db.query("SELECT app.create_session($1,$2,'MOBILE')", [userId, hash(token)]);
    return actor(token);
  };
  const made = new Set<number>();
  return {
    async signUp(handle) {
      if ((await deps.db.query('SELECT app.handle_taken($1) t', [handle])).rows[0].t) throw new Error(`the sample handle "${handle}" is already taken in this database; start demo mode on a fresh database`);
      const id = Number((await deps.db.query('SELECT app.create_user($1,$2,$3,$4,$5) id', [handle, 'IN', DEMO_ZONE, true, TERMS_VERSION])).rows[0].id);
      made.add(id);
      return session(id);
    },
    as: session,
    during: (day, hh, mm, fn) => deps.demo!.clock.during(day, hh, mm, fn),
    async discard() {
      for (const id of made) await deps.db.asUser(id, new Date(), (c) => c.query('SELECT app.delete_me()'));
      made.clear();
    },
  };
}

/** Runs the seed for a new account, one account at a time. If the seed fails, the half-made account is deleted (its
 *  handle is free again) and the sign-up gets the reason in the { error, message } envelope, as Apple's and Google's
 *  sample-data and debug modes fail soft and say what happened (review of Wave 5A slices 1-3, L5). */
export function demoWelcome(app: FastifyInstance, deps: Deps): ((userId: number) => Promise<void>) | undefined {
  const demo = deps.demo;
  if (!demo) return undefined;
  const world = demoWorld(app, deps);
  let queue: Promise<void> = Promise.resolve();
  const welcome = async (userId: number) => {
    try { await demo.seed.welcome(world, userId); } catch (e) {
      await deps.db.asUser(userId, new Date(), (c) => c.query('SELECT app.delete_me()'));
      const why = e instanceof HttpError ? String(e.extra.demo ?? e.message) : e instanceof Error ? e.message : String(e);
      throw new HttpError(503, 'UNAVAILABLE', { message: 'Demo mode could not build its sample data. Nothing was kept; try again.', demo: why });
    }
  };
  return (userId) => (queue = queue.catch(() => undefined).then(() => welcome(userId)));
}
