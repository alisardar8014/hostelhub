# HostelHub

Multi-tenant hostel-management SaaS for Pakistan. This repository currently contains the
**Phase 1 foundation only**: a TypeScript monorepo with an Express 5 API skeleton, a React + Vite
shell, shared contracts and a test setup. **No hostel-management feature exists yet** (no
authentication, tenants, residents, fees or subscriptions). Those arrive in later phases, as
planned in [`docs/implementation-roadmap.md`](docs/implementation-roadmap.md).

## Status - read this first

> **Phase 1 is NOT complete and NOT verified.** The scaffold was written in a sandbox with no
> network access. Dependencies were never installed, so **nothing has been built, linted,
> formatted, unit-tested, integration-tested or run in a browser yet.**

What was actually checked (in the sandbox, without installing anything):

| Check                                                                                                                                             | Result                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| All JSON files parse                                                                                                                              | Passed (11 files)                                                                                                                                                                    |
| `node --check` on the `.mjs` files                                                                                                                | Passed (3 files)                                                                                                                                                                     |
| TypeScript **syntax** check of all 44 `.ts`/`.tsx` files (sandbox TypeScript 6.0.3, public syntactic-diagnostics API)                             | Passed, 0 syntax problems                                                                                                                                                            |
| Full TypeScript compile with the sandbox compiler                                                                                                 | **Not a valid type-check**: every error was explained by packages that are not installed (zod, vitest, express, react, node and vite types). No error pointed at a tsconfig mistake. |
| Relative-import resolution (56 imports), `.env.example` vs the zod schema (10/10 keys), workspace and `package.json` consistency, LF line endings | Passed                                                                                                                                                                               |
| Secret/credential pattern scan                                                                                                                    | No hits; no `.env` file exists                                                                                                                                                       |
| `scripts/pin-deps.mjs` and `scripts/verify-deps.mjs` helper logic on an offline fixture                                                           | Passed (4 checks)                                                                                                                                                                    |

What could **not** run, and why:

| Not run                                                           | Reason                                                                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm install`, `npm ls`, `npm audit`                              | No network (DNS lookup of `registry.npmjs.org` fails)                                              |
| `npm run verify:deps` (`npm view`)                                | No network; it timed out                                                                           |
| ESLint, Prettier (`npm run lint`, `npm run format:check`)         | Not installed. Prettier has **not** been applied: run `npm run format` once before `npm run check` |
| Full type-check, `npm run build`                                  | Dependencies and type packages not installed                                                       |
| Vitest unit tests (API, contracts, web)                           | Vitest not installed                                                                               |
| `npm run test:integration` (MongoDB replica-set transaction test) | Needs Vitest, mongodb-memory-server and a `mongod` binary download                                 |
| Playwright end-to-end tests                                       | Needs Playwright and a browser download                                                            |
| Starting the API or the web app                                   | Nothing installed; the API also needs a MongoDB                                                    |
| Node 24                                                           | The sandbox runs Node 22.22.2; the project baseline is **Node 24**                                 |

All dependency versions are **unverified candidates**. See
[`docs/DEPENDENCY_VERIFICATION.md`](docs/DEPENDENCY_VERIFICATION.md).

## Structure

```
hostelhub/
â”œâ”€ apps/
â”‚  â”œâ”€ api/                 Express 5 + Mongoose API (versioned under /api/v1)
â”‚  â”‚  â”œâ”€ src/config/       environment validation (zod)
â”‚  â”‚  â”œâ”€ src/http/         logger, request id, security, validation, error handling
â”‚  â”‚  â”œâ”€ src/db/           isolated Mongoose connection and transaction helper
â”‚  â”‚  â”œâ”€ src/routes/       /api/v1 router (health and ready probes only)
â”‚  â”‚  â””â”€ test/             Vitest + Supertest tests, real-replica-set integration test
â”‚  â””â”€ web/                 React + Vite shell (routing, API client, Playwright e2e)
â”œâ”€ packages/contracts/     shared zod schemas and types (API envelopes, errors, health)
â”œâ”€ scripts/                verify-deps.mjs, pin-deps.mjs
â””â”€ docs/                   Phase 0 planning documents + dependency verification record
```

## Prerequisites

- **Node.js 24** (see `.nvmrc`; `engines` and `engine-strict` enforce it) and npm 10 or newer.
- Git.
- A MongoDB you control for running the API (the API refuses to start without a reachable
  database). **Transactions need a replica set.** A hosted cluster or a local `mongod` started with
  `--replSet` both work. The automated integration tests do **not** need your own MongoDB; they
  download a test binary (needs network on first run).
- Windows notes: the repository forces LF line endings (`.gitattributes`, `.editorconfig`).
  Keep the project path short. `.nvmrc` is not read automatically by every Node version manager
  on Windows; check `node -v` prints `v24.x`.

## Setup

```bash
node -v                       # must print v24.x
npm run verify:deps           # reads the registry; compare with docs/DEPENDENCY_VERIFICATION.md
npm install                   # resolves peers; stop on any ERESOLVE and read it (no --force)
npm ls --all                  # no missing/invalid/UNMET PEER lines
npm run format                # first time only: applies Prettier to the scaffold
```

Environment files (placeholders only; copy, then edit locally; never commit real values):

```bash
cp Backend/.env.example Backend/.env      # PowerShell: Copy-Item Backend/.env.example Backend/.env
cp Frontend/.env.example Frontend/.env      # optional
```

`.env` files are git-ignored. `MONGODB_URI` is required; the example is a credential-free local
placeholder.

## Run locally

```bash
npm run dev:api     # http://127.0.0.1:4000   (needs a reachable MONGODB_URI)
npm run dev:web     # http://127.0.0.1:5173   (proxies /api to the API)
```

Probes: `GET /api/v1/health` (liveness) and `GET /api/v1/ready` (200 only when the database
answers a ping, otherwise 503). Neither returns configuration or secrets.

## Checks and tests

```bash
npm run check              # format:check + lint + typecheck + unit tests
npm run lint
npm run typecheck
npm test                   # unit tests of all workspaces (Vitest, Supertest; no database needed)
npm run test:integration   # starts a real mongod replica set; proves commit AND rollback of a transaction
npm run build              # contracts -> api -> web
npm run test:e2e:install   # once: downloads the Chromium browser for Playwright
npm run test:e2e           # starts the Vite dev server; the API response is mocked in the browser
```

MongoDB test binary: **8.2.6**, set in `Backend/test/helpers/mongo-replset.ts` (override with the
`MONGOMS_VERSION` environment variable). 8.2.6 is the default binary of mongodb-memory-server 11.1.0
according to its release notes; that it downloads and runs on your machine is **not yet confirmed**.
Choose the MongoDB major you will run in production and set `MONGOMS_VERSION` to match.

## Decisions and deviations

Approved: npm workspaces (`apps/api`, `apps/web`, `packages/contracts`); TypeScript 6.0.x; Node 24;
React, Vite, Express 5, Mongoose, Zod, Vitest, Supertest, Playwright; mongodb-memory-server
replica-set tests; consistent JSON envelope, centralized errors, validation and pagination.

Choices made in this scaffold (review them):

- **Health routes** are `GET /api/v1/health` and `/api/v1/ready`. The Phase 0 API contract listed
  `/healthz` and `/readyz`; this follows your instruction to keep everything under `/api/v1`.
  The Phase 0 documents have not been updated.
- **Pagination limits are not hard-coded.** `createPaginationQuerySchema` takes the limits as
  arguments, because the defaults (20 / 100) are still awaiting approval (decision register
  A-12b). It is not wired to any route yet.
- **Contracts in dev/tests** resolve to the TypeScript source through aliases; **production builds**
  use the compiled `packages/contracts/dist`, so build the contracts first (`npm run build` does).
- **No authentication, CORS credentials, sessions or cookies** yet. CORS allows only origins listed
  in `CORS_ALLOWED_ORIGINS` and no credentials.
- **Logging** records only request id, method, path (no query string), status and duration, plus
  redaction of sensitive keys. Headers, cookies, bodies and query strings are never logged.
- **Rate limiting** is in-memory per process. A shared store is a later decision.
- **No CI workflow** is included, and nothing is configured for deployment.
- **No React lint plugins** (for example react-hooks) are installed yet, to keep dependencies minimal.
- `tsx watch --env-file-if-exists=.env` (API dev script) relies on tsx forwarding the Node flag; not
  yet confirmed with the installed versions.
- `Connection#transaction()` and `Connection#openUri()` (Mongoose) are used in `Backend/src/db`;
  the integration test is what confirms them.

## Next steps (after the checks above pass)

1. Run the setup and every check on a machine with network access; fix what fails.
2. `npm run pin:deps -- --write`, reinstall, re-run the checks, commit `package-lock.json`.
3. Record the real results in this README, then review Phase 1 against the roadmap exit criteria
   (AC-GEN-02, 03, 04, 05, 07, 08 in `docs/acceptance-criteria.md`).
