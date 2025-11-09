const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.QUEUECTL_DB || path.resolve(process.cwd(), 'queuectl.sqlite');

function init() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      command TEXT NOT NULL,
      state TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      locked_by TEXT,
      run_after INTEGER DEFAULT 0,
      priority INTEGER DEFAULT 0,
      timeout_seconds INTEGER DEFAULT 0,
      run_at INTEGER DEFAULT 0,
      output_path TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_state_runafter_priority ON jobs(state, run_after, priority);

    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS workers (
      pid INTEGER PRIMARY KEY,
      started_at TEXT
    );

    CREATE TABLE IF NOT EXISTS metrics (
      name TEXT PRIMARY KEY,
      value INTEGER
    );
  `);

  // defaults
  const get = db.prepare('SELECT value FROM config WHERE key = ?');
  const set = db.prepare('INSERT OR REPLACE INTO config(key,value) VALUES(?,?)');
  if (!get.get('backoff_base')) set.run('backoff_base', '2');
  if (!get.get('default_max_retries')) set.run('default_max_retries', '3');

  const mget = db.prepare('SELECT value FROM metrics WHERE name = ?');
  const mset = db.prepare('INSERT OR REPLACE INTO metrics(name,value) VALUES(?,?)');
  if (!mget.get('processed')) mset.run('processed', 0);
  if (!mget.get('succeeded')) mset.run('succeeded', 0);
  if (!mget.get('failed')) mset.run('failed', 0);

  return db;
}

module.exports = { init };
