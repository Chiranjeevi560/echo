/* A mutation of a SQL function body has no effect when a later migration re-creates the same function: the old body
   never runs, so the mutation "survives" in CI although nothing is wrong with the tests (the Wave 2B close-out's
   first CI run, where 0009 re-created app.run_job from 0007). The dry run (MUTATE_DRY=1, a step of npm run check)
   reports such a mutation as stale, so it is retargeted before it reaches CI. */
import { readdirSync, readFileSync } from 'node:fs';

const FN = /CREATE (?:OR REPLACE )?FUNCTION (app\.\w+)\s*\(/g;

/** The function whose body holds the first occurrence of `text` in `sql`, or null when it lies outside every body. */
export function enclosingFunction(sql: string, text: string): string | null {
  const at = sql.indexOf(text);
  if (at < 0) return null;
  let found: string | null = null;
  for (const m of sql.matchAll(FN)) {
    if (m.index! > at) break;
    const open = sql.indexOf('$$', m.index!), close = open < 0 ? -1 : sql.indexOf('$$', open + 2);
    found = open >= 0 && close > at ? m[1]! : null;
  }
  return found;
}

/** The later migration (by file name) that re-creates the function a mutation of `file` targets, or null. */
export function shadowedBy(file: string, text: string, dir = 'db/migrations'): string | null {
  const name = /([^/]+\.sql)$/.exec(file)?.[1];
  if (!name || !file.startsWith(dir)) return null;
  const fn = enclosingFunction(readFileSync(file, 'utf8'), text);
  if (!fn) return null;
  const again = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION ${fn.replace('.', '\\.')}\\s*\\(`);
  return readdirSync(dir).filter((f) => f.endsWith('.sql') && f > name).sort().reverse()
    .find((f) => again.test(readFileSync(`${dir}/${f}`, 'utf8'))) ?? null;
}
