/* A stand-in for the mutation runner, for db/test/reaper.test.ts: it guards a root, "mutates" a file, starts a test
   Postgres and a long child, reports their ids, then ends the way argv[2] says (exit, throw, or wait for a signal). */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { startPg } from '../pg.ts';
import { guardRoot, run } from '../reaper.ts';

const [mode, file] = process.argv.slice(2) as [string, string];
const root = guardRoot(() => writeFileSync(file, 'original'));
writeFileSync(file, 'mutated');
const db = startPg();
const pid = Number(readFileSync(`${db.dir}/d/postmaster.pid`, 'utf8').split('\n')[0]);
void run('sh', ['-c', `echo $$ > '${file}.child'; exec sleep 600`]);
while (!existsSync(`${file}.child`) || !readFileSync(`${file}.child`, 'utf8').trim()) await new Promise((r) => setTimeout(r, 20));
const childPid = Number(readFileSync(`${file}.child`, 'utf8'));
console.log(JSON.stringify({ root, pid, childPid, dir: db.dir }));
if (mode === 'exit') process.exit(0);
if (mode === 'throw') throw new Error('runner failed');
setInterval(() => undefined, 1000);
