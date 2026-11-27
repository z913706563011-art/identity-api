# Identity API Implementation Plan

> Implement each stage in the working session, record development decisions, run real verification, and commit the results to Git.

**Goal:** Return the same MySQL-persisted UUID v4 for repeated requests with the same ordered pair of id1 and id2.

**Architecture:** Controller/DTO handle HTTP and validation; the service handles lookup and creation; DatabaseService executes parameterized SQL; IdentityCache provides a disposable Redis cache. A MySQL unique constraint on the pair enforces consistency.

**Source:** Pages 1-7 of the supplied Code Test.pdf and the agreed layered implementation plan.

## Tasks and deliverables

- [x] Project, configuration, and Git: compilable application, lockfile, environment template, and development log.
- [x] Core API and MySQL: first observe 404 failures in request tests, then implement lookup/creation, uniqueness, and validation. Verify new, repeated, and different pairs, boundary input, and SQL-looking strings.
- [x] Errors and concurrency: verify sanitized errors, one row for 20 simultaneous identical requests, and consistent case/whitespace semantics.
- [x] Redis: fall back to MySQL on eviction or unavailability; verify application restart, malformed cache contents, and recovery; cache only persisted UUIDs.
- [x] Documentation and delivery: README, environment example, sequence diagram, Swagger, and Docker; verify compilation, tests, formatting, credential exclusion from Git, and real HTTP behavior.

## Review focus

- Treat the two IDs as an ordered pair; do not conflate (A,B) with (B,A).
- Treat a duplicate-key conflict as success only after finding the exact same ID pair.
- Keep MySQL comparisons and cache keys consistent for case and trailing spaces.
- Redis outages must not block startup or invalidate committed database results.
- Tests must not modify the development database; real credentials must not enter Git.

Verification scope: the native WSL deployment and a fresh Git clone passed verification. Docker Engine was subsequently installed in WSL 2 Ubuntu, and the production build, service startup, and nine container acceptance scenarios passed. A remote Git destination has not yet been configured.
