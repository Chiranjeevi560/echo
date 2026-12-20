/* Loaded with --import into every helper process a test starts: the helper ends when the process that started it is gone,
   so a test run that is killed leaves nothing waiting for ever (review of slice 7, S7-L2). */
const parent = process.ppid;
setInterval(() => { if (process.ppid !== parent) process.exit(1); }, 250).unref();
