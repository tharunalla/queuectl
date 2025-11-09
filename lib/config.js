const dbModule = require('./db');
const db = dbModule.init();

function get(key) {
  const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key);
  return row ? row.value : null;
}

function set(key, value) {
  db.prepare('INSERT OR REPLACE INTO config(key,value) VALUES(?,?)').run(key, String(value));
}

module.exports = { get, set };
