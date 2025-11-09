const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.QUEUECTL_LOG_DIR || path.resolve(process.cwd(), 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

function pathForJob(jobId) {
  return path.join(LOG_DIR, `${jobId}.log`);
}

function append(jobId, text) {
  const p = pathForJob(jobId);
  fs.appendFileSync(p, text + '\n');
  return p;
}

function read(jobId) {
  const p = pathForJob(jobId);
  if (!fs.existsSync(p)) return '';
  return fs.readFileSync(p, 'utf8');
}

module.exports = { pathForJob, append, read };
