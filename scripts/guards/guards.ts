/* Industrial guards (ADR 0031; owner, 2026-12-06: "add all guards and walls"). Rules that were written down and still
   broken become machine checks, as Google's presubmit and Meta's land-blocking checks make a broken rule impossible
   to land rather than asking people to remember it. This file has no imports outside Node, so the git hooks can run it
   from any checkout, and the tests can run it in a scratch repository.

   claude      Claude Code PreToolUse hook (.claude/settings.json): reads the tool call on stdin and refuses (exit 2)
               a Bash command that breaks a rule below. Every other command passes untouched.
   pre-commit  git hook: refuses a staged file that holds secrets by its kind (.env, keys, keystores, local settings).
               scripts/hooks/pre-commit runs the gitleaks scan of the staged change first.
   pre-push    git hook: refuses a push while a CI run on the branch is queued or running (cancel-in-progress would
               cancel it), and runs npm run check.
   install     points git at scripts/hooks (npm's prepare step runs it).
   status      prints whether this checkout's hooks are on; --strict exits 1 when they are not (npm run check).

   The rules, each from a break on record (docs/WORK_LOG.md):
   - git stash, in any form but list and show: it swept uncommitted work away (2026-12-07). Copy the file aside.
   - git checkout, git restore or git reset --hard over a file with uncommitted changes, and git clean -f: they throw
     work away with no copy.
   - git add -A, --all, -u, ., :/ or *, and git commit -a: files are committed by name, never by sweep (a scraped
     page with keys was committed unscanned, 2026-12-07).
   - --no-verify on commit or push, and moving core.hooksPath anywhere but scripts/hooks: they switch the hooks off.
   - git push while a CI run on that branch is queued or in progress: the advisor's push cancelled run 47602462395.
     When GitHub cannot be asked, the push is refused too (fail closed). */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export const HOOKS_PATH = 'scripts/hooks';
/** CI run states that mean a run has not finished (GitHub Actions' run statuses). */
export const UNFINISHED = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

/** What a rule needs to know about the checkout and CI. */
export interface Ctx {
  /** The given paths (or, for none, the whole tree) that have uncommitted changes, staged or not. */
  dirty(paths: string[]): string[];
  /** Untracked files a clean would delete. */
  untracked(): string[];
  /** A CI run of the branch that has not finished, as a short description, or null; throws when GitHub cannot say. */
  ciRunning(branch: string): string | null;
  /** The branch HEAD is on. */
  branch(): string;
}

/** Splits a shell command into simple commands and their words, quotes honoured. A `sh -c '…'` (or bash, zsh) is
 *  opened up, so a rule cannot be stepped round by wrapping. Not a full shell parser: it errs towards finding git. */
export function commands(line: string): string[][] {
  const out: string[][] = [];
  let words: string[] = [], word = '', quote: string | null = null, has = false;
  const end = () => { if (has) words.push(word); word = ''; has = false; };
  const flush = () => { end(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < line.length) word += line[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; has = true; continue; }
    if (c === '\\' && i + 1 < line.length) { word += line[++i]; has = true; continue; }
    if (c === ' ' || c === '\t') { end(); continue; }
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || c === '`') { flush(); continue; }
    if (c === '$' && line[i + 1] === '(') { flush(); i++; continue; }
    word += c; has = true;
  }
  flush();
  // Open up sh -c / bash -c / zsh -c and eval, whose argument is itself a command line.
  return out.flatMap((w) => {
    const shell = /(^|\/)(sh|bash|zsh|dash)$/.test(w[0] ?? '') ? w.indexOf('-c') : -1;
    if (shell > 0 && w[shell + 1]) return [w, ...commands(w[shell + 1]!)];
    if (w[0] === 'eval') return [w, ...commands(w.slice(1).join(' '))];
    return [w];
  });
}

const PREFIXES = new Set(['exec', 'command', 'nohup', 'time', 'env', 'sudo', 'builtin', 'xargs']);
/** A git invocation inside one simple command: its global options and its subcommand with arguments, or null. */
export function gitCall(words: string[]): { global: string[]; sub: string; args: string[] } | null {
  let i = 0;
  while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]!) || PREFIXES.has(words[i]!))) i++;
  if (!/(^|\/)git$/.test(words[i] ?? '')) return null;
  const global: string[] = [];
  for (i++; i < words.length && words[i]!.startsWith('-'); i++) {
    global.push(words[i]!);
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path'].includes(words[i]!) && i + 1 < words.length) global.push(words[++i]!);
  }
  return i < words.length ? { global, sub: words[i]!, args: words.slice(i + 1) } : null;
}

const SWEEPS = new Set(['-A', '--all', '-u', '--update', '.', ':/', ':/.', '*', '--no-ignore-removal']);
/** Why this command line is refused, or null when it may run. */
export function refusal(line: string, ctx: Ctx): string | null {
  for (const w of commands(line)) {
    const g = gitCall(w);
    if (!g) continue;
    const { global, sub, args } = g, opts = args.filter((a) => a.startsWith('-')), rest = (a: string[]) => a.filter((x) => !x.startsWith('-'));
    const hooks = global.findIndex((x, i) => global[i - 1] === '-c' && /^core\.hookspath=/i.test(x));
    if (hooks >= 0 && global[hooks] !== `core.hooksPath=${HOOKS_PATH}`) return `git -c core.hooksPath switches the hooks off; they stay at ${HOOKS_PATH} (ADR 0031)`;
    if (sub === 'stash' && !['list', 'show'].includes(args[0] ?? '')) {
      return 'git stash is refused (owner rule 2026-12-07: it swept uncommitted work away). Copy the file aside, and restore from the copy (ADR 0031)';
    }
    if (sub === 'add' && args.some((a) => SWEEPS.has(a) || /^-[a-zA-Z]*A/.test(a))) return 'git add -A, --all, -u or . is refused: add files by name (ADR 0031)';
    if (sub === 'commit' && opts.some((a) => a === '--all' || /^-[a-zA-Z]*a/.test(a) && !a.startsWith('--'))) return 'git commit -a is refused: add files by name, then commit (ADR 0031)';
    if ((sub === 'commit' || sub === 'push' || sub === 'merge' || sub === 'rebase') && opts.some((a) => a === '--no-verify' || (sub === 'commit' && /^-[a-zA-Z]*n/.test(a) && !a.startsWith('--')))) {
      return `git ${sub} --no-verify switches the hooks off (ADR 0031)`;
    }
    if (sub === 'config' && args.some((a) => /^core\.hookspath$/i.test(a))) {
      const v = rest(args).filter((a) => !/^core\.hookspath$/i.test(a));
      if (opts.some((o) => /^--(unset|unset-all|remove-section)$/.test(o)) || (v[0] !== undefined && v[0] !== HOOKS_PATH)) return `core.hooksPath stays ${HOOKS_PATH} (ADR 0031)`;
    }
    if (sub === 'checkout' || sub === 'restore') {
      const dd = args.indexOf('--');
      const staged = sub === 'restore' && opts.includes('--staged') && !opts.includes('--worktree') && !opts.includes('-W');
      if (!staged) {
        const paths = dd >= 0 ? args.slice(dd + 1) : sub === 'restore' ? rest(args).filter((a) => !/^--source/.test(a)) : rest(args).filter((a) => existsSync(a) || a === '.' || a === ':/');
        const whole = paths.some((p) => p === '.' || p === ':/') || (sub === 'checkout' && opts.some((o) => o === '-f' || o === '--force'));
        const lost = whole ? ctx.dirty([]) : paths.length ? ctx.dirty(paths) : [];
        if (lost.length) return `git ${sub} would overwrite uncommitted work in ${lost.slice(0, 5).join(', ')}. Copy the file aside first (ADR 0031)`;
      }
    }
    if (sub === 'reset' && args.includes('--hard') && ctx.dirty([]).length) return `git reset --hard would throw away uncommitted work in ${ctx.dirty([]).slice(0, 5).join(', ')} (ADR 0031)`;
    if (sub === 'clean' && opts.some((o) => o === '--force' || /^-[a-zA-Z]*f/.test(o)) && !opts.some((o) => o === '--dry-run' || (/^-[a-zA-Z]*n/.test(o) && !o.startsWith('--')))) {
      const gone = ctx.untracked();
      if (gone.length) return `git clean -f would delete ${gone.length} untracked file(s), e.g. ${gone.slice(0, 3).join(', ')}; move them to a holding folder instead (ADR 0031)`;
    }
    if (sub === 'push') {
      if (opts.some((o) => o === '--force' || o === '-f' || o.startsWith('--force-with-lease') || o === '--mirror' || o === '--delete' || o === '-d')) return 'a forced, mirror or delete push is refused (ADR 0031)';
      let running: string | null;
      try { running = ctx.ciRunning(ctx.branch()); } catch (e) { return `cannot tell whether a CI run is in progress, so the push waits: ${(e as Error).message.split('\n')[0]} (ADR 0031)`; }
      if (running) return `a CI run on ${ctx.branch()} has not finished (${running}); a push now would cancel it (cancel-in-progress). Wait for it (ADR 0031)`;
    }
  }
  return null;
}

/** Staged files that hold secrets by their kind, whatever their content. */
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$)[^/]+)?|[^/]+\.(pem|p12|pfx|key|keystore|jks|mobileprovision)|id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|service-account[^/]*\.json|\.npmrc|\.netrc|settings\.local\.json)$/;
export function secretFiles(staged: string[]): string[] {
  return staged.filter((f) => SECRET_FILE.test(f));
}

const sh = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
/** The real checkout and GitHub. */
export const realCtx: Ctx = {
  dirty: (paths) => sh('git', ['status', '--porcelain', '-z', '--untracked-files=no', '--', ...paths]).split('\0').filter(Boolean).map((l) => l.slice(3)),
  untracked: () => sh('git', ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean),
  ciRunning: (branch) => {
    const runs = JSON.parse(sh('gh', ['run', 'list', '--branch', branch, '--limit', '30', '--json', 'databaseId,status,workflowName'])) as { databaseId: number; status: string; workflowName: string }[];
    const r = runs.find((x) => UNFINISHED.has(x.status));
    return r ? `${r.workflowName} run ${r.databaseId} is ${r.status}` : null;
  },
  branch: () => sh('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
};

/** Whether this checkout's git hooks are Echo's. */
export const hooksOn = (): boolean => { try { return sh('git', ['config', '--get', 'core.hooksPath']).trim() === HOOKS_PATH; } catch { return false; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  if (mode === 'claude') {
    let input: { tool_name?: string; tool_input?: { command?: string } } = {};
    try { input = JSON.parse(readFileSync(0, 'utf8')) as typeof input; } catch { /* not a tool call: nothing to judge */ }
    const why = input.tool_name === 'Bash' && input.tool_input?.command ? refusal(input.tool_input.command, realCtx) : null;
    if (why) { process.stderr.write(`Refused by Echo's guard: ${why}\n`); process.exit(2); }
  } else if (mode === 'pre-commit') {
    const bad = secretFiles(sh('git', ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR']).split('\0').filter(Boolean));
    if (bad.length) { console.error(`pre-commit: refused, these files hold secrets by their kind: ${bad.join(', ')} (ADR 0031)`); process.exit(1); }
  } else if (mode === 'pre-push') {
    // stdin: "<local ref> <local sha> <remote ref> <remote sha>" per ref being pushed.
    const refs = readFileSync(0, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[2]!.replace(/^refs\/heads\//, ''));
    for (const branch of new Set(refs)) {
      let running: string | null;
      try { running = realCtx.ciRunning(branch); } catch (e) { console.error(`pre-push: refused, cannot tell whether a CI run on ${branch} is in progress: ${(e as Error).message.split('\n')[0]}`); process.exit(1); }
      if (running) { console.error(`pre-push: refused, a CI run on ${branch} has not finished (${running}); a push would cancel it (ADR 0031)`); process.exit(1); }
    }
    const r = spawnSync('npm', ['run', 'check'], { stdio: 'inherit' });
    if (r.status !== 0) { console.error('pre-push: refused, npm run check failed (ADR 0031)'); process.exit(1); }
  } else if (mode === 'install') {
    if (existsSync('.git')) { sh('git', ['config', 'core.hooksPath', HOOKS_PATH]); console.log(`git hooks: ${HOOKS_PATH}`); }
  } else if (mode === 'status') {
    const on = hooksOn();
    console.log(on ? `git hooks: on (${HOOKS_PATH})` : `git hooks: OFF; run npm run hooks to turn them on (ADR 0031)`);
    // CI checks out a fresh copy with no hooks; there the CI jobs themselves are the guard.
    if (!on && process.argv[3] === '--strict' && process.env.CI !== 'true') process.exit(1);
  } else {
    console.error('usage: node scripts/guards/guards.ts claude | pre-commit | pre-push | install | status [--strict]');
    process.exit(2);
  }
}
