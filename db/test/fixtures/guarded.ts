/* A stand-in for the mutation runner, for db/test/reaper.test.ts: it guards a root and tests a mutant through the
   runner's own tryMutant. Inside the check it reaps once (the runner reaps after every child), starts a test Postgres
   and a long child, reports their ids, then ends the way argv[2] says (exit, throw, or wait for a signal or a SIGKILL). */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { startPg } from '../pg.ts';
import { guardRoot, reap, run, tryMutant } from '../reaper.ts';

const [mode, file] = process.argv.slice(2) as [string, string];
if (!existsSync(file)) writeFileSync(file, 'original');
const root = guardRoot();
// 'next': the check passes and the runner goes on to the next mutation; 'edit': a person edits the file mid-check.
if (mode === 'edit') console.log(JSON.stringify({ root }));
if (mode === 'next' || mode === 'edit') {
  await tryMutant(root, file, 'original', 'mutated', async () => { if (mode === 'edit') writeFileSync(file, 'edited by a person'); return true; });
  console.log(JSON.stringify({ root, after: readFileSync(file, 'utf8') }));
  process.exit(0);
}
await tryMutant(root, file, 'original', 'mutated', async () => {
  reap(root);
  const db = startPg();
  const pid = Number(readFileSync(`${db.dir}/d/postmaster.pid`, 'utf8').split('\n')[0]);
  void run('sh', ['-c', `echo $$ > '${file}.child'; exec sleep 600`]);
  while (!existsSync(`${file}.child`) || !readFileSync(`${file}.child`, 'utf8').trim()) await new Promise((r) => setTimeout(r, 20));
  const childPid = Number(readFileSync(`${file}.child`, 'utf8'));
  console.log(JSON.stringify({ root, pid, childPid, dir: db.dir }));
  if (mode === 'exit') process.exit(0);
  if (mode === 'throw') throw new Error('runner failed');
  return new Promise<boolean>(() => setInterval(() => undefined, 1000));
});
