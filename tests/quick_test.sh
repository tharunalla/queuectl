#!/usr/bin/env bash
set -e

CLI=node ./bin/queuectl.js
NODE=$(which node)

# clean DB
rm -f queuectl.sqlite
rm -rf logs || true

# start worker
$NODE ./bin/run_worker.js &
WPID=$!
sleep 1

# enqueue and wait
$CLI enqueue '{"id":"t1","command":"echo ok","max_retries":1}'
$CLI enqueue '{"id":"t2","command":"/bin/false","max_retries":1}'

sleep 3
$CLI status
$CLI dlq:list || true

kill -INT $WPID || true
