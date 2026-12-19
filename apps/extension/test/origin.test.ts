/* Where the extension sends what it captures (Claude Security candidate 39), and where it may watch (candidate 24). */
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { WATCHED_HOSTS } from '../../../packages/shared/src/contracts/api.ts';
import { extensionManifest, extensionOrigin } from '../origin.ts';

const SRC = readFileSync('apps/extension/src/manifest.json', 'utf8');
describe('the server of a build', () => {
  it('is an https origin for a release; only a development build talks to this machine, and says so', () => {
    expect(extensionOrigin({ ECHO_EXTENSION_ORIGIN: 'https://api.echo.example' })).toEqual({ origin: 'https://api.echo.example', dev: false });
    expect(extensionOrigin({})).toEqual({ origin: 'http://localhost:3000', dev: true });
    expect(() => extensionOrigin({ NODE_ENV: 'production' })).toThrow(/ECHO_EXTENSION_ORIGIN is required/);
    for (const bad of ['http://api.echo.example', 'http://localhost:3000', 'https://api.echo.example/', 'https://api.echo.example/v1', 'https://u:p@api.echo.example', 'nonsense']) expect(() => extensionOrigin({ ECHO_EXTENSION_ORIGIN: bad })).toThrow();
    const release = JSON.parse(extensionManifest(SRC, { origin: 'https://api.echo.example', dev: false })) as { name: string; host_permissions: string[] };
    expect([release.name, release.host_permissions]).toEqual(['Echo capture', ['https://api.echo.example/*']]);
    expect((JSON.parse(extensionManifest(SRC, { origin: 'http://localhost:3000', dev: true })) as { name: string }).name).toBe('Echo capture (development)');
  });
  it('is fixed in the worker when it is built: a release holds no localhost, and nothing stored can change it', async () => {
    const out = await build({ entryPoints: ['apps/extension/src/worker.ts'], bundle: true, write: false, format: 'iife', define: { __SERVER__: JSON.stringify('https://api.echo.example') } });
    const calls: string[] = []; let hear: (m: object, s: object) => void = () => undefined;
    const chrome = { runtime: { id: 'me', onMessage: { addListener: (f: typeof hear) => { hear = f; } } }, storage: { local: { get: async (d: object) => ({ ...d, token: 't', on: true, server: 'http://localhost:3000' }) } } };
    new Function('chrome', 'fetch', out.outputFiles[0]!.text)(chrome, async (u: string) => { calls.push(u); return {}; });
    hear({ type: 'play', url: 'https://open.spotify.com/track/a', title: 'A' }, { id: 'me' }); hear({ type: 'pause', seconds: 40 }, { id: 'me' });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.sort()).toEqual(['https://api.echo.example/v1/capture', 'https://api.echo.example/v1/events']);
    expect(out.outputFiles[0]!.text).not.toContain('localhost:3000');
  });
});
it('the hosts whose plays may be marked as captured automatically are the ones the extension watches', () => {
  const m = JSON.parse(SRC) as { content_scripts: { matches: string[] }[] };
  expect(m.content_scripts.flatMap((c) => c.matches).map((x) => new URL(x.replaceAll('*', '')).hostname.replace(/^www\./, ''))).toEqual([...WATCHED_HOSTS]);
});
