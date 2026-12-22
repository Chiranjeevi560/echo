/* Industrial guards (ADR 0031; owner, 2026-12-06: "add all guards and walls"). Rules that were written down and still
   broken become machine checks, as Google's presubmit and Meta's land-blocking checks make a broken rule impossible
   to land rather than asking people to remember it. This file has no imports outside Node, so the git hooks can run it
   from any checkout, and the tests can run it in a scratch repository.

   claude      Claude Code PreToolUse hook (.claude/settings.json): reads the tool call on stdin and refuses (exit 2)
               a shell command that breaks a rule below, and a git tool no rule can read. Every other call passes.
   pre-commit  git hook: refuses a staged file that holds secrets by its kind (.env, keys, keystores, local settings).
               scripts/hooks/pre-commit runs the gitleaks scan of the staged change first.
   pre-push    git hook: refuses a push while a CI run on the branch is queued or running (cancel-in-progress would
               cancel it), and runs npm run check.
   install     copies the hooks and this file into the repository's own .git folder and points git there (npm's prepare
               step runs it), so checking out a branch never changes the hooks git runs (candidate 16 of the scan triage).
   status      prints whether this checkout's hooks are on and the same as the tracked ones; --strict exits 1 when they
               are not (npm run check).

   The rules, each from a break on record (docs/WORK_LOG.md):
   - git stash, in any form but list and show: it swept uncommitted work away (2026-12-07). Copy the file aside.
   - git checkout, git restore or git reset --hard over a file with uncommitted changes, and git clean -f: they throw
     work away with no copy.
   - git add -A, --all, -u, ., :/ or *, and git commit -a: files are committed by name, never by sweep (a scraped
     page with keys was committed unscanned, 2026-12-07).
   - --no-verify on commit or push, and setting core.hooksPath by hand: they switch the hooks off.
   - git push while a CI run on that branch is queued or in progress: the advisor's push cancelled run 47602462395.
     When GitHub cannot be asked, the push is refused too (fail closed). */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, matchesGlob, resolve } from 'node:path';

/** Where the hooks are written and reviewed; git runs the installed copies (installedHooks). */
export const HOOKS_PATH = 'scripts/hooks';
/** Each installed file, and the tracked file it is a copy of. */
export const HOOK_FILES: Record<string, string> = { 'pre-commit': `${HOOKS_PATH}/pre-commit`, 'pre-push': `${HOOKS_PATH}/pre-push`, 'guards.mts': 'scripts/guards/guards.ts' };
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

/** A $ or backquote the shell takes as it is (single-quoted, escaped, or in $'…') is written as one of these, so a $ or
 *  backquote left in a word is one the shell works out at run time (final review of slice 7, F2). */
const LITERAL: Record<string, string> = { $: '\uE024', '`': '\uE060' };
const lit = (ch: string) => LITERAL[ch] ?? ch;
/** Follows a $ or substitution outside quotes: the shell splits what it gives into words, so it may add an option. */
const SPLIT = '\uE000', SUBST = `$()${SPLIT}`;
/** The word as the shell hands it on: what a shell given it (sh -c, eval, env -S) reads again. */
export const literal = (w: string) => w.replaceAll(LITERAL.$!, '$').replaceAll(LITERAL['`']!, '`').replaceAll(SPLIT, '');
/** One escape of $'…' (bash(1), QUOTING), from just after its backslash: the character it stands for, and where it ends. */
function ansiEscape(line: string, i: number): [string, number] {
  const c = line[i]!, plain: Record<string, string> = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' };
  if (Object.hasOwn(plain, c)) return [plain[c]!, i];
  const rest = line.slice(i);
  for (const [re, radix] of [[/^x([0-9a-fA-F]{1,2})/, 16], [/^u([0-9a-fA-F]{1,4})/, 16], [/^U([0-9a-fA-F]{1,8})/, 16], [/^([0-7]{1,3})/, 8]] as const) {
    const m = re.exec(rest);
    if (m) return [String.fromCodePoint(Math.min(parseInt(m[1]!, radix), 0x10ffff)), i + m[0].length - 1];
  }
  if (c === 'c' && i + 1 < line.length) return [String.fromCharCode(line.charCodeAt(i + 1) & 31), i + 1];
  return [`\\${c}`, i];
}

/** Splits a shell command into simple commands and their words, quotes honoured. A `sh -c '…'` (or bash, zsh) is
 *  opened up, so a rule cannot be stepped round by wrapping. Not a full shell parser: it errs towards finding git. */
export function commands(line: string): string[][] {
  const out: string[][] = [];
  let words: string[] = [], word = '', quote: string | null = null, has = false, tick = false;
  // A redirection (2>/dev/null, <<< "text") is no word of the command, wherever it stands (R-L1). What is written to is
  // judged as the argument of a command called ">", and text handed to a shell is a command line of its own.
  let redirect = '', given: string[] = [];
  const end = () => {
    if (has) {
      if (!redirect) words.push(word); else if (redirect === '<<<') given.push(word); else if (redirect.includes('>')) out.push(['>', word]);
      redirect = '';
    }
    word = ''; has = false;
  };
  const flush = () => {
    end(); redirect = '';
    if (words.length > 1 || (words.length && words[0] !== SUBST)) out.push(words);
    if (SHELL.test(words[afterPrefixes(words)] ?? '')) out.push(...given.map(literal).flatMap(commands));
    words = []; given = [];
  };
  // A substitution ($(echo git) stash, git `echo stash`, git push origin $(echo +main)) is read as a command of its own,
  // and leaves $() in the word it stood in, so what surrounds it is still one command whose word is worked out at run
  // time (scan candidate 48; final review of slice 7, F2). A ( … ) group leaves nothing.
  type Outer = { words: string[]; word: string; has: boolean; redirect: string; given: string[] } | null;
  const outer: Outer[] = [];
  const opens = () => { outer.push({ words, word, has, redirect, given }); words = []; word = ''; has = false; redirect = ''; given = []; };
  const closes = () => { flush(); const o = outer.pop(); if (o) { ({ words, word, has, redirect, given } = o); word += SUBST; has = true; } };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      if (c === (quote === 'ansi' ? "'" : quote)) quote = null;
      else if (quote === "'") word += lit(c);
      else if (quote === 'ansi') { if (c === '\\' && i + 1 < line.length) { const [ch, end] = ansiEscape(line, i + 1); word += [...ch].map(lit).join(''); i = end; } else word += lit(c); }
      // In double quotes a backslash escapes only $ ` " \ and a newline (bash(1), QUOTING); elsewhere it stays.
      else if (c === '\\' && i + 1 < line.length && '$`"\\\n'.includes(line[i + 1]!)) word += lit(line[++i]!);
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; has = true; continue; }
    // $'…' is a quote with escapes, and $"…" a double quote (bash(1), QUOTING): a literal, not a value worked out (F2).
    if (c === '$' && (line[i + 1] === "'" || line[i + 1] === '"')) { quote = line[i + 1] === "'" ? 'ansi' : '"'; has = true; i++; continue; }
    if (c === '\\' && i + 1 < line.length) { word += lit(line[++i]!); has = true; continue; }
    if (c === ' ' || c === '\t') { end(); continue; }
    const arrow = /^(?:&>>?|<<<|<<-?|<>|<&|>>|>&|>\||[<>])/.exec(line.slice(i, i + 3))?.[0];
    if (arrow) {
      if (/^(\d+|\{\w+\})$/.test(word)) { word = ''; has = false; } // the number of the file it opens: 2>
      end(); redirect = arrow; i += arrow.length - 1; continue;
    }
    if (c === '\n' || c === ';' || c === '|' || c === '&') { flush(); continue; }
    if (c === '$' && line[i + 1] === '(') { opens(); i++; continue; }
    if (c === '(') { flush(); outer.push(null); continue; }
    if (c === ')') { closes(); continue; }
    if (c === '`') { if (tick) closes(); else opens(); tick = !tick; continue; }
    word += c === '$' ? `$${SPLIT}` : c; has = true;
  }
  flush();
  // Open up sh -c / bash -lc / zsh -xc and eval, whose argument is itself a command line, behind any prefix (env -i,
  // sudo -u me), so a rule cannot be stepped round by wrapping (slice 6 review, S6-L1).
  const open = (w: string[]): string[][] => {
    const at = afterPrefixes(w);
    const shell = SHELL.test(w[at] ?? '') ? w.findIndex((x, i) => i > at && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(x)) : -1;
    if (shell > 0 && w[shell + 1]) return [w, ...commands(literal(w[shell + 1]!))];
    if (w[at] === 'eval') return [w, ...commands(literal(w.slice(at + 1).join(' ')))];
    // find runs the words after -exec, up to ";" or "+" (R-L1).
    if (base(w[at] ?? '') === 'find') {
      return [w, ...w.flatMap((x, i) => {
        if (!/^-(exec|ok)(dir)?$/.test(x)) return [];
        const stop = w.findIndex((y, j) => j > i && (y === ';' || y === '+'));
        return open(w.slice(i + 1, stop < 0 ? undefined : stop));
      })];
    }
    // env -S 'git stash' (also -S'…' and --split-string=…) splits its value into the command line (slice 6 recheck, nit 1).
    // -S may close a cluster of short flags (-vS, -iS; slice 6 recheck 2, nit 1).
    const split = w.slice(0, at).flatMap((x, i) => {
      if (x === '--split-string') return [w[i + 1] ?? ''];
      if (x.startsWith('--split-string=')) return [x.slice(15)];
      const s = /^-[a-zA-Z0]*?S(.*)$/s.exec(x);
      return s ? [s[1] || (w[i + 1] ?? '')] : [];
    });
    if (split.length && w.slice(0, at).some((x) => base(x) === 'env')) return [w, ...commands(literal([...split, ...w.slice(at)].join(' ')))];
    return [w];
  };
  return out.flatMap(open);
}

/** The command a word names, written as a path or not (/usr/bin/env). */
const base = (w: string) => w.slice(w.lastIndexOf('/') + 1);
const SHELL = /(^|\/)(sh|bash|zsh|dash|ksh)$/;
const PREFIXES = new Set(['exec', 'command', 'nohup', 'time', 'env', 'sudo', 'doas', 'builtin', 'xargs', 'nice', 'stdbuf', 'timeout', 'gtimeout', 'caffeinate', 'setsid', 'ionice', 'watch']);
/** The shell's own words that may stand before a command: if git …, ! git …, { git …; } (R-L1). */
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'while', 'until', 'do', '!', '{', 'coproc']);
/** Each prefix's options that take the next word as their value (env -u NAME, sudo -u USER, nice -n 5, …); any other
 *  option of a prefix stands alone (time -p, env -i, sudo -E). */
const VALUED: Record<string, ReadonlySet<string>> = {
  env: new Set(['-u', '-C', '-S', '-P', '--split-string']), sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U']), doas: new Set(['-u', '-C']),
  nice: new Set(['-n']), xargs: new Set(['-I', '-L', '-n', '-P', '-s', '-d', '-E', '-a']), stdbuf: new Set(['-i', '-o', '-e']),
  timeout: new Set(['-k', '-s']), gtimeout: new Set(['-k', '-s']), caffeinate: new Set(['-t', '-w']), ionice: new Set(['-c', '-n', '-p']), watch: new Set(['-n']), exec: new Set(['-a']), time: new Set(['-o', '-f']),
};
/** The index of the first word after any assignments, prefixes and their options. */
function afterPrefixes(words: string[]): number {
  let i = words[0] === 'function' && words[2] === '{' ? 3 : 0, prefix: string | null = null; // function f { git …; }
  while (KEYWORDS.has(words[i] ?? '')) i++;
  while (i < words.length) {
    const w = words[i]!;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { i++; continue; }
    if (PREFIXES.has(base(w))) { prefix = base(w); i++; continue; }
    // A prefix's own options (env -i, sudo -u me, sudo --user=me, env --): never the command.
    if (prefix !== null && w.startsWith('-')) { i += VALUED[prefix]?.has(w) || (prefix === 'env' && /^-[a-zA-Z0]+S$/.test(w)) ? 2 : 1; continue; }
    if (/^g?timeout$/.test(prefix ?? '') && /^[\d.]+[smhd]?$/.test(w)) { i++; continue; } // how long it may run
    break;
  }
  return i;
}
/** Environment variables that set git configuration from outside the command (git-config(1), ENVIRONMENT): with them
 *  core.hooksPath can be moved, or an alias made, where no rule can see it (S6-L1). */
const CONFIG_ENV = /^(GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS|GLOBAL|SYSTEM|NOSYSTEM)|GIT_CONFIG)=/;
/** A git invocation inside one simple command: its global options and its subcommand with arguments, or null. */
export function gitCall(words: string[]): { global: string[]; sub: string; args: string[] } | null {
  let i = afterPrefixes(words);
  if (!/(^|\/)git$/.test(words[i] ?? '')) return null;
  const global: string[] = [];
  for (i++; i < words.length && words[i]!.startsWith('-'); i++) {
    global.push(words[i]!);
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path'].includes(words[i]!) && i + 1 < words.length) global.push(words[++i]!);
  }
  return i < words.length ? { global, sub: words[i]!, args: words.slice(i + 1) } : null;
}

/** Whether an option is this long one, whole or cut short: git takes any prefix that fits one option only (--no-verif,
 *  --forc), with or without a value. Three letters are enough to be judged as the whole (two, for --all). */
const long = (o: string, full: string) => { const name = o.split('=')[0]!; return name.length >= Math.min(5, full.length - 1) && full.startsWith(name); };
/** Whether a cluster of short options holds this letter (-uf is -u -f). */
const short = (o: string, letter: string) => new RegExp(`^-[a-zA-Z]*${letter}`).test(o) && !o.startsWith('--');
/** The git commands a rule below judges: a command whose name is worked out at run time may be git, so it may not carry them. */
const JUDGED = new Set(['stash', 'add', 'commit', 'push', 'merge', 'rebase', 'config', 'checkout', 'restore', 'switch', 'reset', 'clean']);
const SWEEPS = new Set(['-A', '--all', '-u', '--update', '.', ':/', ':/.', '*', '--no-ignore-removal']);
/** Why this command line is refused, or null when it may run. */
export function refusal(line: string, ctx: Ctx): string | null {
  for (const w of commands(line)) {
    // Git configuration set through the environment, wherever it is assigned (a prefix, export, env): refused whole.
    if (w.some((x) => CONFIG_ENV.test(x))) return 'setting git configuration through GIT_CONFIG_* is refused: it can switch the hooks off or alias a refused command (ADR 0031)';
    const name = w[afterPrefixes(w)] ?? '';
    if (/[$`]/.test(name) && w.some((x) => JUDGED.has(x))) return `the command ${literal(name)} is worked out at run time, and may be git: write git out (ADR 0031)`;
    const why = ghRefusal(w) ?? ownRefusal(w);
    if (why) return why;
    const g = gitCall(w);
    if (!g) continue;
    const { global, sub, args } = g, opts = args.filter((a) => a.startsWith('-')), rest = (a: string[]) => a.filter((x) => !x.startsWith('-'));
    // A subcommand or option the shell works out at run time ($S, $(…), `…`, \${S:-stash}) could be any of the rules below,
    // so it is refused, as a command name is (final review of slice 7, F2). For a command a rule judges, so is any word:
    // git add $F is git add -A when F is -A. Only a commit's message may be worked out, in double quotes (-m "$C"):
    // outside them the shell splits it, and -m $C with C="x --no-verify" switches the hooks off.
    const message = (i: number) => sub === 'commit' && !args[i]!.includes(SPLIT) && /^(-[a-zA-Z]*[mFC]|--message|--file|--reuse-message)$/.test(args[i - 1] ?? '');
    const unread = [sub, ...global, ...(JUDGED.has(sub) ? args.filter((_, i) => !message(i)) : opts)].find((x) => /[$`]/.test(x));
    if (unread !== undefined) return `git with ${literal(unread)} is worked out at run time, and may be a refused command or option: write it out (ADR 0031)`;
    const hooks = global.findIndex((x, i) => global[i - 1] === '-c' && /^core\.hookspath=/i.test(x));
    if (hooks >= 0) return 'git -c core.hooksPath switches the hooks off; npm run hooks sets them (ADR 0031)';
    // An alias made on the command line, or configuration read from the environment, hides the real command.
    if (global.some((x, i) => global[i - 1] === '-c' && /^alias\./i.test(x))) return 'git -c alias.* is refused: it can run a refused command under another name (ADR 0031)';
    if (global.some((x) => x.startsWith('--config-env'))) return 'git --config-env is refused: it sets configuration where no rule can see it (ADR 0031)';
    if (sub === 'stash' && !['list', 'show'].includes(args[0] ?? '')) {
      return 'git stash is refused (owner rule 2026-12-07: it swept uncommitted work away). Copy the file aside, and restore from the copy (ADR 0031)';
    }
    if (sub === 'add' && args.some((a) => SWEEPS.has(a) || /^-[a-zA-Z]*[Au]/.test(a) || long(a, '--all') || long(a, '--update'))) return 'git add -A, --all, -u or . is refused: add files by name (ADR 0031)';
    if (sub === 'commit' && opts.some((a) => long(a, '--all') || short(a, 'a'))) return 'git commit -a is refused: add files by name, then commit (ADR 0031)';
    if ((sub === 'commit' || sub === 'push' || sub === 'merge' || sub === 'rebase') && opts.some((a) => long(a, '--no-verify') || (sub === 'commit' && short(a, 'n')))) {
      return `git ${sub} --no-verify switches the hooks off (ADR 0031)`;
    }
    if (sub === 'config' && rest(args).some((a) => /^alias\./i.test(a)) && rest(args).length > 1) return 'making a git alias is refused: it can run a refused command under another name (ADR 0031)';
    if (sub === 'config' && args.some((a) => /^core\.hookspath$/i.test(a))) {
      const v = rest(args).filter((a) => !/^core\.hookspath$/i.test(a));
      if (opts.some((o) => /^--(unset|unset-all|remove-section)$/.test(o)) || v[0] !== undefined) return 'core.hooksPath is set by npm run hooks only (ADR 0031)';
    }
    if (sub === 'checkout' || sub === 'restore') {
      const dd = args.indexOf('--');
      const staged = sub === 'restore' && opts.includes('--staged') && !opts.includes('--worktree') && !opts.includes('-W');
      if (!staged) {
        const paths = (dd >= 0 ? args.slice(dd + 1) : sub === 'restore' ? rest(args).filter((a) => !/^--source/.test(a)) : rest(args).filter((a) => existsSync(literal(a)) || a === '.' || a === ':/')).map(literal);
        const whole = paths.some((p) => p === '.' || p === ':/') || (sub === 'checkout' && opts.some((o) => short(o, 'f') || long(o, '--force')));
        const lost = whole ? ctx.dirty([]) : paths.length ? ctx.dirty(paths) : [];
        if (lost.length) return `git ${sub} would overwrite uncommitted work in ${lost.slice(0, 5).join(', ')}. Copy the file aside first (ADR 0031)`;
      }
    }
    // git switch -f / --discard-changes throws work away like git checkout -f (S6-L1).
    if (sub === 'switch' && opts.some((o) => long(o, '--discard-changes') || long(o, '--force') || short(o, 'f'))) {
      const lost = ctx.dirty([]);
      if (lost.length) return `git switch --discard-changes would overwrite uncommitted work in ${lost.slice(0, 5).join(', ')}. Copy the file aside first (ADR 0031)`;
    }
    if (sub === 'reset' && opts.some((o) => long(o, '--hard')) && ctx.dirty([]).length) return `git reset --hard would throw away uncommitted work in ${ctx.dirty([]).slice(0, 5).join(', ')} (ADR 0031)`;
    if (sub === 'clean' && opts.some((o) => long(o, '--force') || short(o, 'f')) && !opts.some((o) => o === '--dry-run' || short(o, 'n'))) {
      const gone = ctx.untracked();
      if (gone.length) return `git clean -f would delete ${gone.length} untracked file(s), e.g. ${gone.slice(0, 3).join(', ')}; move them to a holding folder instead (ADR 0031)`;
    }
    if (sub === 'push') {
      if (opts.some((o) => short(o, 'f') || short(o, 'd') || ['--force', '--force-with-lease', '--force-if-includes', '--mirror', '--delete', '--prune'].some((x) => long(o, x)))) return 'a forced, mirror or delete push is refused (ADR 0031)';
      // A refspec that starts with + forces, and one that starts with : deletes the remote branch (S6-L1).
      if (rest(args).slice(1).some((r) => r.startsWith('+') || r.startsWith(':'))) return 'a forced, mirror or delete push is refused: a refspec with + forces and one with : deletes (ADR 0031)';
      let running: string | null;
      try { running = ctx.ciRunning(ctx.branch()); } catch (e) { return `cannot tell whether a CI run is in progress, so the push waits: ${(e as Error).message.split('\n')[0]} (ADR 0031)`; }
      if (running) return `a CI run on ${ctx.branch()} has not finished (${running}); a push now would cancel it (cancel-in-progress). Wait for it (ADR 0031)`;
    }
  }
  return null;
}

/** Why a gh command is refused: one that merges past the required checks, or writes the rules that require them (scan
 *  candidate 42). A plain gh pr merge passes: GitHub itself refuses it until every required check is green. */
function ghRefusal(words: string[]): string | null {
  const at = afterPrefixes(words), args = words.slice(at + 1), name = base(words[at] ?? '');
  if (/^(curl|wget)$/.test(name) && args.some((a) => /\bapi\.github\.com\b/i.test(a)) && args.some((a) => /^(-X.*|--request.*|--method.*|-[a-zA-Z]*[dFT].*|--(data|json|form|upload-file|post|body).*)$/.test(a))) return 'writing to GitHub with curl or wget is refused: use gh, whose calls are judged (ADR 0031)';
  if (name !== 'gh') return null;
  if (args[0] === 'alias' && /^(set|import)$/.test(args[1] ?? '')) return 'making a gh alias is refused: it can run a refused command under another name (ADR 0031)';
  if (args.includes('merge') && args.includes('pr') && args.some((a) => long(a, '--admin') || long(a, '--auto'))) return 'gh pr merge --admin or --auto is refused: a pull request is merged by hand once every required check is green (ADR 0031)';
  const writes = args.some((a, i) => (/^(-X|--method)$/.test(args[i - 1] ?? '') && a.toUpperCase() !== 'GET') || (/^(-X|--method=)./.test(a) && !/GET$/i.test(a)) || /^(-[fF]|--field|--raw-field|--input)/.test(a));
  if (args[0] !== 'api') return null;
  const path = apiPath(args.slice(1));
  // One GraphQL address reads and writes alike, so the query decides: a mutation, or one this cannot see (a file, standard
  // input, no query at all), can change a ruleset or turn on auto-merge (review of slice 7, S7-L6).
  if (path === 'graphql') {
    const queries = args.map((a) => /^(?:-[fF]|--(?:raw-)?field=)?query=(.*)$/s.exec(a)?.[1]).filter((q) => q !== undefined); // a later one replaces an earlier one
    // A $ or backquote left in the query is worked out at run time, wherever it stands (" $Q", "mut$Q"; R2-L1); a
    // GraphQL variable in single quotes or escaped is a literal and passes.
    if (!queries.length || queries.some((q) => /^@|[$`]/.test(q) || /\bmutation\b/i.test(literal(q))) || args.some((a) => /^--input/.test(a))) return 'a gh api graphql call that writes, or whose query cannot be read here, is refused: it can change a ruleset or merge (ADR 0031)';
    return null;
  }
  if (!writes) return null;
  // A path worked out at run time holds a $ or its $() stand-in (R-L1). One that ends in a slash (pulls/15/merge/) or is
  // missing cannot be matched against the rules below either, so it is refused too (final review of slice 7).
  if (/[$`]|\/$|^$/.test(path)) return 'a gh api write whose path is worked out at run time is refused: write the path out (ADR 0031)';
  if (/(^|\/)(rulesets|protection|actions\/permissions)(\/|$)/.test(path)) return 'changing the rules of the default branch through gh api is refused: the ruleset is a reviewed file (ADR 0031)';
  if (/(^|\/)(pulls\/\d+\/merge|merges)$/.test(path)) return 'merging through gh api is refused: use gh pr merge, once every required check is green (ADR 0031)';
  if (/(^|\/)git\/refs(\/|$)/.test(path)) return 'moving a branch through gh api is refused: push it, so the guards see it (ADR 0031)';
  return null;
}
/** The address a gh api call asks for, as GitHub reads it: without the host, the leading slash and what follows "?". */
function apiPath(args: string[]): string {
  for (let i = 0; i < args.length; i++) {
    if (/^(-[XfFHpqt]|--(method|field|raw-field|header|preview|jq|template|input|hostname|cache))$/.test(args[i]!)) { i++; continue; }
    if (args[i]!.startsWith('-')) continue;
    const path = args[i]!.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/s, '').replace(/^\/+/, '');
    try { return decodeURIComponent(path); } catch { return path; }
  }
  return '';
}

/** The guard's own files. They are changed with an editor, in a reviewed commit: a shell command that replaces or deletes
 *  one would switch the guard off without a word (R-L1). */
const OWN = ['.claude/settings.json', 'scripts/guards/guards.ts', `${HOOKS_PATH}/pre-commit`, `${HOOKS_PATH}/pre-push`, '.git/echo-hooks/guards.mts', '.git/echo-hooks/pre-commit', '.git/echo-hooks/pre-push'];
/** Whether this path, which may hold *, ?, [ab] and {a,b}, is one of them, or (`within`) a folder that holds one. */
const ownFile = (arg: string, within: boolean): string | undefined => {
  const path = resolve(arg).split('/');
  return arg === '' ? undefined : OWN.find((o) => { const own = resolve(o).split('/'); return (within ? path.length <= own.length : path.length === own.length) && path.every((p, i) => p === own[i] || matchesGlob(own[i]!, p)); });
};
function ownRefusal(words: string[]): string | null {
  const at = afterPrefixes(words), git = gitCall(words);
  const name = git ? git.sub : base(words[at] ?? ''), args = (git ? git.args : words.slice(at + 1)).filter((a) => !a.startsWith('-'));
  if (git && name !== 'rm' && name !== 'mv') return null;
  const into = args.at(-1) ?? '', from = args.slice(0, -1);
  const gone = /^(rm|unlink|shred)$/.test(name) ? args : name === 'mv' ? from : [];
  const written = name === '>' || name === 'tee' || name === 'truncate' || (name === 'sed' && words.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a))) ? args
    : name === 'dd' ? args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3))
      : /^(cp|mv|ln|install|rsync)$/.test(name) ? [into, ...from.map((f) => `${into}/${base(f)}`)] : [];
  const hit = gone.map((a) => ownFile(a, true)).find(Boolean) ?? written.map((a) => ownFile(a, false)).find(Boolean);
  return hit ? `replacing or deleting ${hit} from the shell is refused: it is the guard itself. Change it with an editor, in a reviewed commit (ADR 0031)` : null;
}

/** Staged files that hold secrets by their kind, whatever their content. */
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$)[^/]+)?|[^/]+\.(pem|p12|pfx|key|keystore|jks|mobileprovision)|id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|service-account[^/]*\.json|\.npmrc|\.netrc|settings\.local\.json)$/;
export function secretFiles(staged: string[]): string[] {
  return staged.filter((f) => SECRET_FILE.test(f));
}

/** Every call the guards make waits at most this long, so a hung git or gh can never hang a hook past its own limit
 *  (Claude Code gives a hook 60 s); a call that times out throws, and the hook then refuses (S6-L2). */
export const CALL_TIMEOUT_MS = 20_000;
export const sh = (cmd: string, args: string[], limitMs = CALL_TIMEOUT_MS) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: limitMs });
/** The tools that run a shell command, and the git tools that only read. */
const RUNS_COMMANDS = /^(Bash|Monitor|mcp__terminal__run_in_terminal)$/;
const EDITS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;
/** The guard's own file this path names, as the disk finds it: through links, .. and, on the Mac, any case (R2-L2). */
const ownEdit = (file: string): string | undefined => {
  const real = (p: string) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
  return OWN.find((o) => real(o) === real(file)) ?? ownFile(file, false);
};
const GIT_READS = new Set(['status', 'log', 'diff', 'log_or_diff', 'blame', 'show']);
/** What .claude/settings.json is to hold (ADR 0031). Claude Code lets a command run on any exit but 2, so a guard that
 *  cannot start (no file, a syntax error, an old Node) is turned into a refusal (R-L2). */
export const CLAUDE_HOOK = { matcher: 'Bash|Monitor|mcp__terminal__run_in_terminal|mcp__.*_git_.*', command: 'node "$CLAUDE_PROJECT_DIR/scripts/guards/guards.ts" claude || exit 2' };
/** The Claude Code hook's verdict on one tool call: 2 refuses it (with the reason on stderr), 0 lets it run. It fails
 *  closed (S6-L2): input that is not a tool call, and any error while judging (git or gh failing, hanging or answering
 *  nonsense), refuse, because Claude Code runs the command on any exit but 2. */
export function claudeHook(stdin: string, ctx: Ctx): { code: 0 | 2; why?: string } {
  try {
    const input = JSON.parse(stdin) as { tool_name?: unknown; tool_input?: { command?: unknown; file_path?: unknown; notebook_path?: unknown } };
    if (typeof input !== 'object' || input === null) throw new Error('the hook input is not a tool call');
    const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
    // A git tool of an MCP server (GitKraken's git_stash) runs git where no rule can read the command (R-L2).
    const git = /^mcp__.*_git_(\w+)$/.exec(tool)?.[1];
    if (git && !GIT_READS.has(git)) return { code: 2, why: `${tool} changes the repository where the guard cannot judge it: run git with Bash (ADR 0031)` };
    // The tools that write a file could rewrite the guard and its settings, which the shell may not touch (R2-L2).
    if (EDITS.test(tool)) {
      const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
      if (typeof file !== 'string' || file === '') throw new Error(`a ${tool} call with no file`);
      const hit = ownEdit(file);
      return hit ? { code: 2, why: `${tool} on ${hit} is refused: it is the guard itself. The product owner changes it by hand, in a reviewed commit (ADR 0031)` } : { code: 0 };
    }
    if (!RUNS_COMMANDS.test(tool)) return { code: 0 };
    if (tool === 'Monitor' && input.tool_input?.command === undefined) return { code: 0 }; // it may watch a socket instead
    if (typeof input.tool_input?.command !== 'string') throw new Error(`a ${tool} call with no command`);
    const why = refusal(input.tool_input.command, ctx);
    return why ? { code: 2, why } : { code: 0 };
  } catch (e) {
    return { code: 2, why: `the guard could not judge this command, so it is refused: ${(e as Error).message.split('\n')[0]} (ADR 0031)` };
  }
}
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

/** Whether this process runs on a GitHub Actions runner, by the variables the runner sets (best effort, nit n3). */
export const onActions = (env: NodeJS.ProcessEnv): boolean => env.GITHUB_ACTIONS === 'true' && !!env.RUNNER_OS && !!env.GITHUB_RUN_ID;
/** Where the hooks git runs are kept: the .git folder every worktree shares, which no branch can change. A tracked folder
 *  let a checked-out branch bring its own post-checkout hook, which git then ran at once (scan candidate 16). */
export const installedHooks = (): string => join(sh('git', ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim(), 'echo-hooks');
/** Whether git runs Echo's hooks, and they are the ones tracked here. */
export const hooksOn = (): boolean => {
  try {
    const dir = installedHooks();
    return sh('git', ['config', '--get', 'core.hooksPath']).trim() === dir
      && Object.entries(HOOK_FILES).every(([f, from]) => readFileSync(join(dir, f), 'utf8') === readFileSync(from, 'utf8'));
  } catch { return false; }
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  if (mode === 'claude') {
    let stdin = '';
    try { stdin = readFileSync(0, 'utf8'); } catch { /* no input: claudeHook refuses it */ }
    const v = claudeHook(stdin, realCtx);
    if (v.code === 2) { process.stderr.write(`Refused by Echo's guard: ${v.why}\n`); process.exit(2); }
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
    if (existsSync('.git')) {
      const dir = installedHooks();
      mkdirSync(dir, { recursive: true });
      for (const [f, from] of Object.entries(HOOK_FILES)) { writeFileSync(join(dir, f), readFileSync(from)); chmodSync(join(dir, f), 0o755); }
      sh('git', ['config', 'core.hooksPath', dir]);
      console.log(`git hooks: installed from ${HOOKS_PATH}`);
    }
  } else if (mode === 'status') {
    const on = hooksOn();
    console.log(on ? 'git hooks: on' : `git hooks: OFF, or not the ones in ${HOOKS_PATH}; read the difference, then npm run hooks installs them (ADR 0031)`);
    // CI checks out a fresh copy with no hooks; there the CI jobs themselves are the guard. Only GitHub Actions' own
    // variables count (nit n3: CI=true alone is a word anyone can type); this is best effort, not a proof of CI.
    if (!on && process.argv[3] === '--strict' && !onActions(process.env)) process.exit(1);
  } else {
    console.error('usage: node scripts/guards/guards.ts claude | pre-commit | pre-push | install | status [--strict]');
    process.exit(2);
  }
}
