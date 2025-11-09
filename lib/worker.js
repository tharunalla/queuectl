const dbModule = require('./db');
const db = dbModule.init();
const logger = require('./logger');
const config = require('./config');
const child_process = require('child_process');

let shuttingDown = false;

function isoNow() { return new Date().toISOString(); }
function nowSecs() { return Math.floor(Date.now() / 1000); }

function incrementMetric(name, delta) {
  db.prepare('INSERT OR REPLACE INTO metrics(name,value) VALUES(?, COALESCE((SELECT value FROM metrics WHERE name=?),0) + ? )').run(name, name, delta);
}

function pickAndLock(workerId) {
  const now = nowSecs();

  const pickSQL = `
    UPDATE jobs SET state='processing', locked_by = ?, updated_at = ?, run_after = 0
    WHERE id = (
      SELECT id FROM jobs
      WHERE state IN ('pending','failed')
        AND COALESCE(run_after,0) <= ?
        AND COALESCE(run_at,0) <= ?
      ORDER BY priority DESC, created_at
      LIMIT 1
    )
  `;

  const info = db.prepare(pickSQL).run(workerId, isoNow(), now, now);
  if (info.changes === 0) return null;
  return db.prepare('SELECT * FROM jobs WHERE locked_by = ? AND state = "processing" ORDER BY updated_at DESC LIMIT 1').get(workerId);
}

function markCompleted(id, outPath) {
  db.prepare('UPDATE jobs SET state=?, updated_at=?, output_path=? WHERE id=?').run('completed', isoNow(), outPath || null, id);
  incrementMetric('processed', 1);
  incrementMetric('succeeded', 1);
}

function markDead(id, outPath) {
  db.prepare('UPDATE jobs SET state=?, updated_at=?, output_path=? WHERE id=?').run('dead', isoNow(), outPath || null, id);
  incrementMetric('processed', 1);
  incrementMetric('failed', 1);
}

function scheduleRetry(id, attempts, outputPath) {
  const base = parseFloat(config.get('backoff_base') || '2');
  const delay = Math.pow(base, attempts);
  const runAfter = nowSecs() + Math.ceil(delay);
  db.prepare('UPDATE jobs SET state=?, attempts=?, updated_at=?, run_after=?, output_path=? WHERE id=?').run('failed', attempts, isoNow(), runAfter, outputPath || null, id);
}

function runCommandWithTimeout(cmd, timeoutSeconds, jobId) {
  return new Promise((resolve) => {
    const proc = child_process.exec(cmd, { shell: '/bin/bash', maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const code = err.code || 1;
        resolve({ code, stdout: stdout || '', stderr: stderr || '' });
      } else {
        resolve({ code: 0, stdout: stdout || '', stderr: stderr || '' });
      }
    });

    if (timeoutSeconds && timeoutSeconds > 0) {
      const killTimer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch (e) {}
        resolve({ code: 124, stdout: '', stderr: 'timeout' });
      }, timeoutSeconds * 1000);
      proc.on('exit', () => clearTimeout(killTimer));
    }
  });
}

async function workerLoop() {
  const workerId = `w-${process.pid}`;
  console.log(`Worker started pid=${process.pid}`);
  db.prepare('INSERT OR REPLACE INTO workers(pid,started_at) VALUES(?,?)').run(process.pid, isoNow());

  process.on('SIGINT', () => {
    console.log('Worker received SIGINT, will shut down after current job');
    shuttingDown = true;
  });

  while (!shuttingDown) {
    try {
      const job = pickAndLock(workerId);
      if (!job) {
        await new Promise(r => setTimeout(r, 800));
        continue;
      }

      console.log(`Picked job ${job.id} (priority=${job.priority}) -> ${job.command}`);

      const timeout = job.timeout_seconds || 0;
      const result = await runCommandWithTimeout(job.command, timeout, job.id);

      const outPath = logger.pathForJob(job.id);
      logger.append(job.id, `--- RUN ${new Date().toISOString()} ---`);
      if (result.stdout) logger.append(job.id, `STDOUT:\n${result.stdout}`);
      if (result.stderr) logger.append(job.id, `STDERR:\n${result.stderr}`);
      logger.append(job.id, `EXIT_CODE: ${result.code}`);

      if (result.code === 0) {
        markCompleted(job.id, outPath);
        console.log(`Job ${job.id} completed`);
      } else {
        const attempts = job.attempts + 1;
        if (attempts > job.max_retries) {
          markDead(job.id, outPath);
          console.log(`Job ${job.id} moved to DLQ`);
        } else {
          scheduleRetry(job.id, attempts, outPath);
          console.log(`Job ${job.id} failed, scheduled retry #${attempts}`);
        }
      }

    } catch (e) {
      console.error('Worker error:', e && e.stack ? e.stack : e);
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  db.prepare('DELETE FROM workers WHERE pid = ?').run(process.pid);
  console.log('Worker exiting', process.pid);
}

module.exports = { workerLoop };
