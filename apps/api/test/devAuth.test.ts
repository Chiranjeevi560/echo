import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { devAuthDecision } from '../src/domain/devAuth.ts';

describe('development sign-in can never reach production', () => {
  const L = 'http://localhost:3000';
  it.each([
    [{}, L, false], [{ NODE_ENV: 'development' }, L, false], [{ ECHO_DEV_AUTH: '0', NODE_ENV: 'development' }, L, false],
    [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'development' }, L, true],
  ])('%o at %s -> %s', (env, origin, on) => expect(devAuthDecision(env, origin)).toBe(on));
  it.each([
    [{ ECHO_DEV_AUTH: '1' }, L], [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'production' }, L], [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'Development' }, L],
    [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'test' }, L], [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'development' }, 'https://echo.app'],
    [{ ECHO_DEV_AUTH: '1', NODE_ENV: 'development' }, 'http://192.168.1.5:3000'],
  ])('refuses %o at %s', (env, origin) => expect(() => devAuthDecision(env, origin)).toThrow());
  it.each(['production', ''])('the real server refuses to start with NODE_ENV=%s', (NODE_ENV) => {
    const r = spawnSync(process.execPath, ['apps/api/src/main.ts'], { encoding: 'utf8', timeout: 20_000,
      env: { PATH: process.env.PATH, NODE_ENV, ECHO_DEV_AUTH: '1', ECHO_ORIGIN: 'http://localhost:3999', DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none', PORT: '3999' } });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/ECHO_DEV_AUTH needs NODE_ENV=development/);
  });
});
