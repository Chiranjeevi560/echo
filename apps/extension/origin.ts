/** Where a build of the extension sends what it captures (scan candidate 39). A release names its server, over https;
 *  only a development build talks to this machine, where any local program could be the one listening. */
export function extensionOrigin(env: Record<string, string | undefined>): { origin: string; dev: boolean } {
  const raw = env.ECHO_EXTENSION_ORIGIN;
  if (!raw) {
    if (env.NODE_ENV === 'production') throw new Error('ECHO_EXTENSION_ORIGIN is required for a production build of the extension');
    return { origin: 'http://localhost:3000', dev: true };
  }
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.origin !== raw) throw new Error(`ECHO_EXTENSION_ORIGIN must be an https origin with nothing after it (got "${raw}")`);
  return { origin: u.origin, dev: false };
}
/** The manifest of that build: it may reach its own server only, and a development build says so in its name. */
export const extensionManifest = (manifest: string, o: { origin: string; dev: boolean }): string => {
  const m = JSON.parse(manifest) as Record<string, unknown>;
  return `${JSON.stringify({ ...m, name: o.dev ? `${String(m.name)} (development)` : m.name, host_permissions: [`${o.origin}/*`] }, null, 2)}\n`;
};
