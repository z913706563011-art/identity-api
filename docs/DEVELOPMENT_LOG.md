# Development Log

Dates and times use Asia/Hong_Kong (UTC+08:00). Entries record actual actions and observed results. Historical limitations are retained in chronological order; later entries explicitly supersede them.

## 2026-11-25 - Stage 0: requirements and environment

- Implementation was authorized based on the previously agreed plan.
- Available environment: Node.js 24.22.3, npm 11.19.1, MySQL 8.4.13 and Redis 8.0.5 in WSL 2.
- Created an independent repository at `outputs/identity-api`; no existing project was modified.
- Selected NestJS, TypeScript, mysql2 parameterized SQL, Redis, Jest, and Supertest. Integration tests use compiled CommonJS output to avoid a mismatch between test transpilation and production compilation.
- Planned sequence: define the interface, create the schema, implement the core API, handle errors/concurrency, add Redis, and prepare documentation/delivery.
- Separated development and test databases and their Redis key namespaces. Tests clean up their own run-specific records.
- Defined `POST /identities`, requiring two strings with 1-128 characters, rejecting whitespace-only values and preserving case and spaces without trimming. New and existing pairs return HTTP 200 with `{ userID }`. The later Unicode regression work refined length validation to well-formed Unicode scalar values.
- At this stage, environment checks had passed; business functionality was not yet implemented.
- Initial dependency installation found that Swagger 12.1.2 required TypeScript 5/6, conflicting with the globally installed TypeScript 7. TypeScript 6.0.3 and Node16 module resolution were initially selected without forcing incompatible dependencies.
- The initial NestJS 12 ESM packages did not fit the planned CommonJS/Jest build. The first build stopped before business tests. The final project selection became NestJS 11, Swagger 11, and TypeScript 5.9.3, superseding the temporary TypeScript 6 selection.
- Jest's isolated environment did not expose variables loaded through `process.loadEnvFile` within the test. Configuration loading moved to Node's `--env-file-if-exists=.env` startup option, retaining the test database isolation checks.

## Stage 1: core API

- RED: all 20 integration tests failed because `POST /identities` returned 404; compilation succeeded.
- Implemented the controller/DTO, business service, parameterized queries, schema SQL, and migration command.
- Selected `utf8mb4_0900_bin` to distinguish case and trailing spaces, with a unique constraint on `(id1,id2)`.
- After a conflicting insert, reread the exact pair. If no matching pair exists, keep treating the conflict as an error.
- GREEN: compilation and all 20 tests passed; migration of the development database succeeded.

## Stage 2: Redis and errors

- RED: 25 of 29 tests passed; four failed as expected because Redis cache entries were absent.
- Cached only committed UUIDs, using the database name and a SHA-256 digest of the ordered ID array as the key, with a TTL.
- Added background reconnection without waiting at startup, a 500 ms command timeout, and disabled offline queuing. Missing, malformed, or unavailable cache results fall back to MySQL.
- Added checks for database error recovery, UUID primary-key collisions, malformed JSON, and OpenAPI.
- GREEN: all 29 tests passed with real MySQL and Redis, comparing HTTP results against database state. Database error injection replaced only a low-level read method; core persistence scenarios continued to use real storage.

## Stage 3: independent review and regressions

- Review identified Unicode variation-selector length handling, lone UTF-16 surrogates, and Redis timeouts that bounded queuing but not response waiting.
- Additional inspection identified resource cleanup needed when the HTTP port is occupied.
- RED: with the added regressions, seven of 39 tests failed as expected and 32 passed.
- Fixed well-formed Unicode scalar counting, added a 500 ms response deadline for Redis GET/SET, and closed application resources after listen failure. All three targeted regression groups passed.
- Corrected fixtures so at least one field retains the run prefix when the other field is replaced, enabling reliable cleanup.

## Stage 4: pre-delivery verification

- All 39 tests passed, including review-driven regressions.
- Started the actual Node service at `http://localhost:3000`. Two example requests returned the same UUID; independent SQL confirmed one matching row. Missing input returned 400, and OpenAPI returned 200.
- Compose YAML parsed successfully, but Docker Engine was not installed at that point; container execution remained unverified until the later Docker entry below.
- `npm audit --omit=dev` reported zero known production dependency vulnerabilities. The tracked working files and Git history contained none of the machine's actual passwords; `.env`, `node_modules`, and `dist` were untracked.
- Removed the exact test fixture created while reproducing the Unicode defect. Subsequent tests used run-specific cleanup.

## 2026-11-25 22:23:04 +08:00 - clean-clone verification

- A fresh local Git clone passed `npm ci --ignore-scripts`, build, migration, all 39 tests, and formatting checks. Its working tree remained clean.
- Implemented the POST API, validation, MySQL persistence, pair uniqueness, concurrent-insert recovery, Redis caching/fallback, and Swagger/OpenAPI.
- The local demonstration service used port 3000 with Swagger at `/docs`. Its background process ID was recorded outside the repository in the workspace.
- Delivered the README, environment template, schema, tests, sequence diagram, Dockerfile, and Compose configuration.
- Docker execution was still unverified at this timestamp because the engine was absent.
- No remote Git repository had been configured; implementation and logs were committed locally.

## 2026-11-25 23:00:23 +08:00 - Docker runtime verification completed

- Installed and started Docker Engine 29.1.3, Compose 2.40.3, and Buildx 0.30.1 from the Ubuntu package repository, using overlayfs and cgroup v2.
- Generated a random MySQL container root password and stored it only in the ignored local `.env` file.
- `docker compose config --quiet` passed, and the production Dockerfile image built successfully.
- `docker compose up -d --wait` started the API, MySQL 8.4, and Redis. Database/cache health checks passed. The API was mapped to port 3001, with Swagger at `/docs`.
- During the initial verification attempt, the Windows test client reused an idle HTTP connection after synchronous Docker CLI operations and reported `fetch failed`. Independent Windows and Ubuntu probes returned 200, and the application container had not restarted. Using a fresh HTTP connection for each verification request resolved the harness issue; no business-code change was needed.

| Container acceptance scenario                             | Observed result                                                             |
| --------------------------------------------------------- | --------------------------------------------------------------------------- |
| Repeat requests with independent container MySQL query    | Both 200, same UUID, exactly one matching stored row                        |
| 20 concurrent identical new requests                      | All 200, one UUID, one MySQL row                                            |
| Missing required input                                    | 400                                                                         |
| Cached value, TTL, and eviction fallback                  | Cached UUID matched storage, TTL valid, eviction returned the original UUID |
| New pair while Redis container was stopped                | API 200 and correct MySQL persistence                                       |
| Redis restart                                             | Client reconnected and caching resumed                                      |
| Entire stack removed/recreated while retaining the volume | Original UUID and unique record survived                                    |
| Production application identity                           | Non-root node user, UID 1000, Node.js 24.22.3                               |
| OpenAPI JSON                                              | 200 with the actual POST route                                              |

- All nine container scenarios passed. This supersedes the earlier unverified Docker status. Containers were left running for local inspection at that time.
- The remote repository was still unconfigured. Only documentation and verification records changed in this stage.

## 2026-11-26 - submission packaging and learning copy

- Exported the 26 tracked source files and preserved six commits in a Git bundle, then restored the bundle and checked its contents.
- Prepared a separate Chinese learning copy with comments in 15 files, two tutorials, and four diagrams. This personal learning material is excluded from the submission repository.
- Verified code/configuration equivalence between the learning copy and the implementation. An independent temporary copy passed installation, build, all 39 tests, and formatting checks.
- Checked local document links, rendered diagrams, archive integrity, and exclusion of the three known local password values and generated directories.
- The complete dependency installation reported 18 moderate advisories; a production-only audit reported zero. Dependency versions were not changed during packaging.

## 2026-11-27 - English submission documentation

- Translated the README, development history, and implementation plan into English. Prepared English submission instructions and verification notes.
- Made setup instructions portable: reviewers use the repository's environment template and database setup rather than machine-specific external scripts.
- Preserved the existing commit history and the separate Chinese learning copy. Historical commits retain their original document language; the current documentation is English.
- Application code, tests, schema, deployment configuration, and dependency versions were not changed. The Chinese character in a Unicode test remains intentional test data.
- Verification results for this documentation-only delivery are recorded in the English package's `VALIDATION.txt`. The earlier 39-test and nine-scenario Docker results are historical evidence, not newly executed tests in this translation step.

## 2026-11-27 - submission identity and location review

- Confirmed the candidate name as Zhang Xinyu and the reporting timezone as Asia/Hong_Kong (UTC+08:00). Existing timestamp values remain unchanged because their UTC offset is the same.
- Rechecked the assessment: it requires a Git repository, but does not name a hosting platform or require a public repository. GitHub is an available hosting choice, not an explicit assessment requirement.
- Added the candidate name to the README and handoff template. Earlier Git author metadata and document versions remain historical records; they were not rewritten.
- Updated the submission guide and archive. The application, tests, database schema, and deployment configuration remain unchanged.
