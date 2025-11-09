const { v4: uuidv4 } = require('uuid');
const dbModule = require('./db');
const db = dbModule.init();
const config = require('./config');
const logger = require('./logger');

function isoNow() { return new Date().toISOString(); }
function nowSecs() { return Math.floor(Date.now() / 1000); }

function enqueue(payload) {
  const job = typeof payload === 'string' ? JSON.parse(payload) : payload;
  if (!job.command) throw new Error('command required');
  const id = job.id || uuidv4();
  const now = isoNow();
  const maxRetries = job.max_retries || parseInt(config.get('default_max_retries') || '3', 10);
  const runAfter = job.run_after || 0; // seconds since epoch
  const priority = ('priority' in job) ? job.priority : 0;
  const timeout = job.timeout_seconds || 0;
  const runAt = job.run_at || 0; // scheduled absolute epoch (seconds)

  db.prepare(`INSERT INTO jobs (id,command,state,attempts,max_retries,created_at,updated_at,run_after,priority,timeout_seconds,run_at,output_path) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, job.command, 'pending', 0, maxRetries, now, now, runAfter, priority, timeout, runAt, null);

  return id;
}

function list(state) {
  if (state) return db.prepare('SELECT * FROM jobs WHERE state = ? ORDER BY priority DESC, created_at DESC').all(state);
  return db.prepare('SELECT * FROM jobs ORDER BY priority DESC, created_at DESC').all();
}

function getJob(id) {
  return db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
}

function dlqList() {
  return db.prepare("SELECT * FROM jobs WHERE state = 'dead' ORDER BY updated_at DESC").all();
}

function dlqRetry(id) {
  const job = getJob(id);
  if (!job || job.state !== 'dead') throw new Error('No dead job with given id');
  db.prepare('UPDATE jobs SET state=?, attempts=?, updated_at=?, run_after=? WHERE id=?').run('pending', 0, isoNow(), 0, id);
}

module.exports = { enqueue, list, getJob, dlqList, dlqRetry };
