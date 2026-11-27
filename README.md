# Identity API

**Author:** Zhang Xinyu

A NestJS API that maps an ordered pair of external IDs to a persistent UUID v4, using TypeScript, MySQL 8, and Redis.

## Prerequisites

- Node.js 24 (>=24.15.0 and <25) and npm.
- MySQL 8; development and verification used MySQL 8.4.
- Redis for caching and the complete test suite. The API can run without caching by setting `REDIS_ENABLED=false`.
- Alternatively, Docker Engine and the Compose plugin for the containerized demonstration.

The project uses NestJS 11 and TypeScript 5.9.3. Exact dependency versions are recorded in `package-lock.json`. A global Nest CLI or TypeScript installation is not required.

## Installation and local startup

From the repository root:

```powershell
npm ci
Copy-Item .env.example .env
# Edit .env with your database and Redis connection settings.
```

On Linux/macOS, use `cp .env.example .env` instead. Prepare the databases and account as described below, then run:

```shell
npm run build
npm run db:migrate
npm start
```

The default endpoint is `http://localhost:3000/identities`. Swagger UI is available at `http://localhost:3000/docs`, and OpenAPI JSON at `http://localhost:3000/docs-json`.

`npm start` executes the compiled JavaScript in `dist`; rebuild and restart after editing TypeScript. Repository-external scripts or the author's local configuration files are not required.

## Database setup

As a MySQL administrator, create a development database, a separate test database, and an application account. Replace the password placeholder and choose the account host appropriate for your deployment:

```sql
CREATE DATABASE intern_code_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
CREATE DATABASE intern_code_test_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
CREATE USER 'intern_app'@'localhost' IDENTIFIED BY '<replace-with-local-password>';
GRANT ALL PRIVILEGES ON intern_code_test.* TO 'intern_app'@'localhost';
GRANT ALL PRIVILEGES ON intern_code_test_test.* TO 'intern_app'@'localhost';
```

`npm run db:migrate` executes `database/001_create_identities.sql` in `DB_NAME`. The initial table creation is repeatable; it does not upgrade an existing table with a different schema. The test suite applies the same SQL in `DB_TEST_NAME`.

| Column or constraint | Design                                    |
| -------------------- | ----------------------------------------- |
| id1, id2             | VARCHAR(128), NOT NULL, utf8mb4_0900_bin  |
| userID               | CHAR(36), UUID v4, primary key            |
| createdAt            | Automatically recorded creation timestamp |
| uq_identity_pair     | Unique constraint on (id1, id2)           |

## Environment variables

| Variable                | Purpose                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| PORT                    | HTTP port; default 3000                                           |
| DB_HOST / DB_PORT       | MySQL address and port; defaults 127.0.0.1 / 3306                 |
| DB_NAME                 | Application database; required                                    |
| DB_TEST_NAME            | Separate test database; must differ from DB_NAME and end in _test |
| DB_USER / DB_PASSWORD   | Application database credentials; required                        |
| REDIS_ENABLED           | true or false; default true                                       |
| REDIS_HOST / REDIS_PORT | Redis address and port; defaults 127.0.0.1 / 6379                 |
| REDIS_PASSWORD          | Password matching your Redis server configuration                 |
| CACHE_TTL_SECONDS       | Cache lifetime; default 300 seconds, range 1-86400                |
| MYSQL_ROOT_PASSWORD     | Used only to initialize MySQL through Compose; set separately     |

Store real credentials in the ignored `.env` file or deployment environment variables. Password fields in `.env.example` are intentionally empty. Existing process environment variables take precedence over values loaded by Node's `--env-file` option. Never commit real credentials.

## API and input conventions

`POST /identities` with `Content-Type: application/json`:

```json
{ "id1": "ABC123", "id2": "XYZ456" }
```

Both creation and subsequent lookup return HTTP 200:

```json
{ "userID": "550e8400-e29b-41d4-a716-446655440000" }
```

PowerShell example:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/identities -ContentType application/json -Body '{"id1":"ABC123","id2":"XYZ456"}'
```

Each ID must be a well-formed string containing 1-128 Unicode scalar values and at least one non-whitespace character. Extra fields are rejected. Case and leading/trailing whitespace are preserved: `A`, `a`, and `A ` are distinct. The pair is ordered, so `(A,B)` and `(B,A)` represent different records. These are explicit design decisions where the assessment leaves behavior open.

| Situation                                                                                                                      | HTTP status                    |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| New or existing pair                                                                                                           | 200                            |
| Missing fields, incorrect types, whitespace-only strings, excessive length, malformed Unicode, extra fields, or malformed JSON | 400                            |
| Database operation fails during a request                                                                                      | 503                            |
| Other unexpected application errors                                                                                            | Controlled NestJS 500 response |

Error responses do not expose SQL, passwords, or internal stack traces. Startup checks MySQL connectivity and exits cleanly on failure; the application can be restarted after the database recovers.

## Concurrency and caching

A valid cache hit returns the cached UUID. On a cache miss, the service queries MySQL. If the pair does not exist, it generates a UUID v4 and inserts the record. The database's unique constraint ensures that only one record can exist for an ordered pair.

If an insert encounters a duplicate key, the service queries the exact pair again and returns the committed winner. If that pair still does not exist, the conflict is treated as an error; a UUID primary-key collision must not be mistaken for a successful lookup. Queries use autocommit rather than a long-lived transaction snapshot.

Redis stores only UUIDs confirmed in MySQL. Keys have the form `identity:v1:<databaseName>:<SHA-256(JSON.stringify([id1,id2]))>`. The serialized array avoids ambiguous field boundaries, and the database namespace separates development and test data. The default TTL is 300 seconds.

Missing or malformed cache entries, Redis failures, and timeouts fall back to MySQL. Redis reconnects in the background without blocking application startup. The client uses a bounded queue, disables offline queuing, and has a 500 ms command timeout. An additional 500 ms application deadline bounds the wait for each GET/SET response; it does not cancel an already-issued command or impose a 500 ms total HTTP deadline. Cache writes cannot invalidate a successful database result.

Mappings are immutable through this API. If an administrator edits database mappings directly, corresponding cache entries must be cleared or allowed to expire. UUID validation checks cached value format, not its authenticity or agreement with MySQL on every hit.

## Tests and independent verification

```shell
npm test
npm run format:check
```

The complete suite requires a reachable MySQL test database and Redis, even if caching is disabled in the application configuration. The test database must differ from the development database and end in `_test`.

Tests first compile with the project-local TypeScript compiler. Jest and Supertest then exercise the compiled application. A separate MySQL connection verifies response UUIDs, stored values, and row counts. Cleanup targets only data and cache keys belonging to the current run.

The 39 tests cover creation, repeat requests, different and swapped pairs, case and whitespace, Unicode boundaries, SQL-looking input, invalid requests, 20 concurrent requests, application restart, cache hits/eviction/corruption, unavailable or non-responsive Redis, sanitized errors, startup cleanup, configuration, and OpenAPI. Narrow method replacements inject database errors, UUID collisions, and hanging cache commands; core persistence scenarios use real services.

For an independent manual check, send the example request twice and run:

```sql
SELECT id1, id2, userID FROM identities
WHERE id1 = 'ABC123' AND id2 = 'XYZ456';
```

There should be exactly one row, with the UUID returned by both requests. This is cross-checking between HTTP and storage, not machine-learning cross-validation. `npm run test:watch` does not rebuild TypeScript automatically.

Actual execution records and verification scope are documented in `docs/DEVELOPMENT_LOG.md`.

## Docker Compose

With Docker Engine and Compose running, copy `.env.example` to `.env` and set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `REDIS_PASSWORD`, and `MYSQL_ROOT_PASSWORD`. From the repository root:

```shell
docker compose up --build -d
docker compose ps
```

Compose starts the API, MySQL 8.4, and Redis. The API is exposed at `http://localhost:3001/identities`, and Swagger at `http://localhost:3001/docs`. MySQL and Redis are accessible through the container network and are not published to host ports. MySQL data uses a named volume.

On first initialization, the MySQL image creates the configured application database and account, then executes the mounted schema SQL. Changing environment variables does not recreate accounts or passwords in an existing volume. `docker compose down` preserves the volume; adding `-v` deletes it and its data.

Compose creates the application database, not the separate test database. To run the full test suite from the host, prepare accessible MySQL/Redis services and a test database as described above; simply starting this Compose stack does not provide host access to its database ports.

On the author's Windows machine, Docker Engine runs inside WSL 2 Ubuntu. Docker commands are executed in Ubuntu from the repository directory. Docker Desktop is not required for that configuration.

The production image build and nine separate container acceptance scenarios were verified on 2026-11-25, including 20 concurrent requests, Redis outage/recovery, and stack recreation with volume persistence. These nine scenarios are distinct from the 39-test Jest suite.

## Repository structure

- `src/identities/`: controller, request DTO, string validator, business service, and Redis cache.
- `src/database.service.ts`: connection pool and parameterized SQL.
- `src/config.ts`: environment configuration validation.
- `src/application.ts` and `src/main.ts`: application assembly and startup.
- `src/scripts/migrate.ts` and `database/`: initial schema migration.
- `test/`: integration and regression tests.
- `docs/sequence.mmd`: main request sequence diagram in Mermaid format.
- `docs/DEVELOPMENT_LOG.md`: decisions, troubleshooting, and verification history.

Development history is preserved in Git. English submission documentation is provided at the latest commit; earlier commits retain their original historical document versions.
