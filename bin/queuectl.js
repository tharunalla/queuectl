#!/usr/bin/env node

const { Command } = require('commander');
const path = require('path');
const child_process = require('child_process');
const dbModule = require('../lib/db');
const queue = require('../lib/queue');
const config = require('../lib/config');
const worker = require('../lib/worker');
const logger = require('../lib/logger');

// ensure DB initialized
dbModule.init();

const program = new Command();
program.name('queuectl').version('1.0.0').description('queuectl CLI');

program.command('enqueue')
  .description('Enqueue job JSON or read from file using @filename')
  .argument('<json_or_file>')
  .action((input) => {
    let payload = input;
    if (input.startsWith('@')) payload = require('fs').readFileSync(input.slice(1), 'utf8');
    try {
      const id = queue.enqueue(payload);
      console.log('Enqueued', id);
    } catch (e) { console.error('Failed to enqueue:', e.message); process.exit(2); }
  });

program.command('list')
  .option('--state <s>')
  .description('List jobs')
  .action((opts) => {
    const rows = queue.list(opts.state);
    rows.forEach(r => console.log(JSON.stringify(r)));
  });

program.command('status')
  .description('Show summary')
  .action(() => {
    const db = dbModule.init();
    const total = db.prepare('SELECT COUNT(*) as c FROM jobs').get().c;
    const states = db.prepare('SELECT state, COUNT(*) as c FROM jobs GROUP BY state').all();
    const workers = db.prepare('SELECT COUNT(*) as c FROM workers').get().c;
    console.log('Jobs total:', total);
    states.forEach(s => console.log(' ', s.state + ':', s.c));
    console.log('Active worker processes:', workers);
  });

program.command('dlq:list')
  .description('List DLQ')
  .action(() => {
    const rows = queue.dlqList();
    rows.forEach(r => console.log(JSON.stringify(r)));
  });

program.command('dlq:retry')
  .description('Retry a DLQ job')
  .argument('<id>')
  .action((id) => {
    try { queue.dlqRetry(id); console.log('Retried', id); } catch (e) { console.error(e.message); process.exit(2); }
  });

program.command('worker:start')
  .description('Start worker processes')
  .option('--count <n>', 'number of workers', '1')
  .action((opts) => {
    const count = parseInt(opts.count, 10);
    for (let i = 0; i < count; i++) {
      const child = child_process.spawn(process.execPath, [path.resolve(__dirname, 'run_worker.js')], { detached: true, stdio: 'ignore' });
      child.unref();
      console.log('Started worker pid=', child.pid);
    }
  });

program.command('worker:stop')
  .description('Stop workers gracefully')
  .action(() => {
    const db = dbModule.init();
    const rows = db.prepare('SELECT pid FROM workers').all();
    if (!rows.length) return console.log('No workers');
    rows.forEach(r => {
      try { process.kill(r.pid, 'SIGINT'); console.log('Signalled', r.pid); } catch (e) { console.log('Failed to signal', r.pid, e.message); db.prepare('DELETE FROM workers WHERE pid=?').run(r.pid); }
    });
  });

program.command('worker:run')
  .description('Run a worker in current process (for debugging)')
  .action(() => {
    worker.workerLoop().catch(e => { console.error(e); process.exit(1); });
  });

program.command('metrics')
  .description('Show simple metrics')
  .action(() => {
    const db = dbModule.init();
    const rows = db.prepare('SELECT * FROM metrics').all();
    rows.forEach(r => console.log(r.name + ':', r.value));
  });

program.command('log')
  .description('Show job log')
  .argument('<jobid>')
  .action((jobid) => {
    console.log(logger.read(jobid));
  });

program.command('config:set')
  .argument('<key> <value>')
  .action((k, v) => { config.set(k, v); console.log('OK'); });

program.command('config:get')
  .argument('<key>')
  .action((k) => { console.log(config.get(k)); });

program.parse(process.argv);
