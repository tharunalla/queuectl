#!/usr/bin/env bash
set -e

CLI=node ./bin/queuectl.js
NODE=$(which node)

# start a background worker (spawned)
$NODE ./bin/run_worker.js &
WPID=$!
sleep 1

# enqueue a quick success
$CLI enqueue '{"id":"demo-ok","command":"echo hello from demo","max_retries":2}'

# enqueue a failing job with retries
$CLI enqueue '{"id":"demo-fail","command":"/bin/false","max_retries":2, "timeout_seconds":5}'

# enqueue a long job that will timeout (timeout 2s)
$CLI enqueue '{"id":"demo-timeout","command":"sleep 5 && echo done","max_retries":1, "timeout_seconds":2}'

# scheduled job 5 seconds in future
RUN_AT=$(( $(date +%s) + 5 ))
$CLI enqueue "{\"id\":\"demo-sched\",\"command\":\"echo scheduled run\",\"run_at\":${RUN_AT}}"

# wait 10s and show status
sleep 10
$CLI status
$CLI dlq:list || true
$CLI metrics

# cleanup
kill -INT $WPID || true
