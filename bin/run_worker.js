#!/usr/bin/env node

// small wrapper to run worker loop in a child process
require('../lib/worker').workerLoop().catch(e => { console.error(e); process.exit(1); });
