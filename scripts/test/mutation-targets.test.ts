import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { enclosingFunction, shadowedBy } from '../mutation-targets.ts';

const fn = (name: string, body: string) => `CREATE OR REPLACE FUNCTION ${name}(p text) RETURNS integer LANGUAGE plpgsql AS $$\nBEGIN ${body} END;\n$$;\n`;

describe('mutation targets (a later migration that re-creates a function makes its old body dead)', () => {
  it('finds the function whose body holds the text, and nothing outside a body', () => {
    const sql = `CREATE TABLE app.t (a int);\n${fn('app.one', 'RETURN 1;')}${fn('app.two', 'RETURN 2;')}GRANT SELECT ON app.t TO x;`;
    expect(enclosingFunction(sql, 'RETURN 1;')).toBe('app.one');
    expect(enclosingFunction(sql, 'RETURN 2;')).toBe('app.two');
    expect(enclosingFunction(sql, 'CREATE TABLE app.t')).toBeNull();
    expect(enclosingFunction(sql, 'GRANT SELECT')).toBeNull();
    expect(enclosingFunction(sql, 'not there')).toBeNull();
  });

  it('names the later migration that re-creates the function, and only a later one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mig-'));
    writeFileSync(join(dir, '0001_a.sql'), fn('app.run_job', 'RETURN 1;'));
    writeFileSync(join(dir, '0002_b.sql'), fn('app.run_job', 'RETURN 2;') + fn('app.other', 'RETURN 3;'));
    writeFileSync(join(dir, '0003_c.sql'), fn('app.run_jobs', 'RETURN 4;'));
    expect(shadowedBy(join(dir, '0001_a.sql'), 'RETURN 1;', dir)).toBe('0002_b.sql');
    expect(shadowedBy(join(dir, '0002_b.sql'), 'RETURN 2;', dir)).toBeNull(); // 0003's app.run_jobs is another function
    expect(shadowedBy(join(dir, '0002_b.sql'), 'RETURN 3;', dir)).toBeNull();
    expect(shadowedBy('apps/api/src/x.ts', 'RETURN 1;', dir)).toBeNull();
  });

  it('finds the real case: app.run_job of 0007, 0009 and 0012 is re-created by 0017, whose own is live', () => {
    expect(shadowedBy('db/migrations/0007_platform.sql', 'lim constant integer := 10000')).toBe('0017_scan_findings.sql');
    expect(shadowedBy('db/migrations/0009_deleted_sessions.sql', 'lim constant integer := 10000')).toBe('0017_scan_findings.sql');
    expect(shadowedBy('db/migrations/0012_security_log.sql', 'lim constant integer := 10000')).toBe('0017_scan_findings.sql');
    expect(shadowedBy('db/migrations/0017_scan_findings.sql', 'lim constant integer := 10000')).toBeNull();
  });
});
