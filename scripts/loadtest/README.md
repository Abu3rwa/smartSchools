# Live lessons load test

Runs the real live lessons socket gateway on one machine, with the database replaced by
in-memory stand-ins that wait a set time per call, and a second process playing every teacher
and student.

```
node scripts/loadtest/liveLessonsGatewayLoad.mjs --classes 20 --students 25 --seconds 60 --db-ms 8
```

It prints event loop delay, how long answers and teacher actions take to be acknowledged,
messages and database calls a second, and memory growth, then PASS or OVER.

The server warns a teacher about to go live once this many classes are open on it. Change the
limits per deploy with `LIVE_MAX_CLASSES` (default 20) and `LIVE_MAX_SOCKETS` (default 600).
While lessons run, the server logs a `live_gateway_load` line each minute with the same figures.
