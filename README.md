# queuectl — Node.js (CommonJS) — Pro deliverable

A production-style job queue CLI with retries, exponential backoff, DLQ, timeouts, priorities, scheduled jobs and job output logging.

## Setup

1. Clone or extract this repo.
2. `npm install`
3. Make executables:
```bash
chmod +x bin/queuectl.js bin/run_worker.js scripts/demo.sh tests/quick_test.sh
```
4. (Optional) `npm link` to install globally.

## Quick usage

Start a spawned worker:
```bash
node ./bin/run_worker.js &
```

Enqueue jobs:
```bash
node ./bin/queuectl.js enqueue '{"id":"job1","command":"echo hi","max_retries":2}'
```

List jobs:
```bash
node ./bin/queuectl.js list --state pending
```

Check status & metrics:
```bash
node ./bin/queuectl.js status
node ./bin/queuectl.js metrics
```

View job logs:
```bash
node ./bin/queuectl.js log job1
```

DLQ operations:
```bash
node ./bin/queuectl.js dlq:list
node ./bin/queuectl.js dlq:retry job1
```

Config:
```bash
node ./bin/queuectl.js config:set backoff_base 3
node ./bin/queuectl.js config:get backoff_base
```

Run demo script:
```bash
./scripts/demo.sh
```

Run quick tests:
```bash
npm test
```

## Architecture Overview

- SQLite persists jobs, workers, config and metrics.
- `lib/queue.js` exposes enqueue & listing functions.
- `lib/worker.js` contains worker loop: atomically picks jobs using an `UPDATE ... WHERE id=(SELECT ...)` pattern and marks them `processing` to prevent duplicates.
- Exponential backoff uses `delay = base ^ attempts` seconds. `backoff_base` is stored in config (default 2).
- Jobs move to `dead` (DLQ) after exceeding `max_retries`.
- Jobs can have `priority` (higher first) and `run_at` to schedule into the future.
- Job output appended to files under `logs/<jobid>.log` and `output_path` stored on the job record.
- Job timeouts are enforced by killing long-running processes; they return exit code 124 and are retried.

## Assumptions & Trade-offs

- `better-sqlite3` is synchronous; good for simplicity and tests but not for extremely high throughput.
- Log files stored on disk; consider rotating logs for production.
- Worker supervision is manual (systemd or PM2 recommended for production).
- The implementation prefers correctness and clarity over micro-optimizations.
