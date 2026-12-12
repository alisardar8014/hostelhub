# Dependency verification record

**Status: NOT VERIFIED.** The Phase 1 scaffold was written in an environment with **no network
access**, so `npm view` / `npm install` could not run. Every version range in the `package.json`
files is a **candidate**, not a verified pin. Each manifest says so in its
`hostelhub.dependencyVersionStatus` field.

Evidence levels used below:

- **Official** - read from the project's own documentation, release notes or the Node.js release
  schedule during Phase 1 Step 0 (2026-10-18).
- **Secondary** - reported by a third party (blog, aggregator, dependency-update pull request).
- **Observed here** - confirmed by running a command in the scaffolding sandbox.
- **None** - no evidence was gathered; the range is a general-knowledge guess about the current major.

| Package | Declared range | Evidence for the range | Level |
|---|---|---|---|
| Node.js | `>=24 <25` (`.nvmrc` 24) | Node 24 is Active LTS until 2026-10-20, then Maintenance until 2028-04-30 | Official |
| typescript | `~6.0.0` | Approved decision (6.0.x). 6.0.3 observed as installed globally in the sandbox; TypeScript 7.0 (2026-07-08) has no stable programmatic API and typescript-eslint did not yet accept it | Official + Observed here |
| typescript-eslint | `^8` | Issue report mentions 8.63.0 with a TypeScript peer range below 6.1.0 | Secondary |
| eslint, @eslint/js | `^9` | None for the current major (ESLint 10 may exist; keep both on the same major) | None |
| vite | `^8` | Vite 8 stable 2026-03-12; needs Node 20.19+ or 22.12+; 8.2.x reported | Official + Secondary |
| @vitejs/plugin-react | `*` | None (must be compatible with the installed Vite 8; `npm install` will report peer conflicts) | None |
| vitest | `^5` | Vitest 5 needs Vite >= 6.4.0 and Node >= 22.12.0; 5.0 gets regular patches, 4.1 only important fixes | Official |
| supertest, @types/supertest | `^7`, `*` | 7.1.4 exists (dependency-update PR, 2026-04-28) | Secondary |
| @playwright/test | `^1.62.0` | Docs list Node 22/24/26; 1.62.0 requires Node >= 20; 1.62.1 reported | Official + Secondary |
| react, react-dom, @types/react(-dom) | `^19.2.0`, `^19` | React 19.2 is the documented line; 19.2.7 reported | Official + Secondary |
| react-router | `^7` | 7.13.x seen in a downstream project | Secondary |
| express | `^5.2.0` | Express 5 needs Node 18+; 5.2.1 (2025-12-01) reported | Official + Secondary |
| @types/express, @types/cors | `^5`, `^2` | None (types major follows Express 5) | None |
| mongoose | `^9` | Official compatibility table: MongoDB server 8.x works with Mongoose 9; 9.8.0 reported | Official + Secondary |
| mongodb-memory-server-core | `^11` | 11.x needs Node >= 20.19.0; default binary 8.2.6 in 11.1.0 (release notes) | Official |
| zod | `^4` | None | None |
| helmet, express-rate-limit, pino, globals | `*` | None | None |
| cors | `^2.8.5` | None | None |
| prettier | `^3` | None | None |
| tsx | `^4` | 4.21.0 observed installed globally in the sandbox | Observed here |
| @types/node | `^24` | Matches the Node 24 baseline | None |

## MongoDB test binary

`Backend/test/helpers/mongo-replset.ts` starts a **single-node replica set** with
`mongodb-memory-server-core` and the MongoDB server binary **8.2.6** (override with the
`MONGOMS_VERSION` environment variable). 8.2.6 is the default binary of mongodb-memory-server
11.1.0 per its release notes. Not yet confirmed: that the binary downloads and runs on your
operating system. Pick the MongoDB major you will use in production (a launch gate) and set
`MONGOMS_VERSION` to match.

## How to verify and pin (needs network and Node 24)

1. `node -v` must print `v24.x`.
2. `npm run verify:deps` - prints, for each dependency, the highest version matching the declared
   range, the latest version, and its `engines.node` and `peerDependencies`. Compare the engines
   and peers with this table. It only reads from the registry.
3. `npm install` - npm resolves peer dependencies and stops with `ERESOLVE` on a conflict. Read
   any conflict; do not use `--force` or `--legacy-peer-deps`.
4. `npm ls --all` - there must be no `missing`, `invalid` or `UNMET PEER` lines.
5. Run the checks: `npm run format` (first time only), `npm run check`, `npm run build`,
   `npm run test:integration`, then `npm run test:e2e:install` and `npm run test:e2e`.
6. Only when those pass: `npm run pin:deps` (dry run), then `npm run pin:deps -- --write`,
   `npm install` (refreshes `package-lock.json`), `npm run format`, and re-run step 5.
   Commit `package-lock.json`.
7. `npm audit` - review the findings; do not auto-fix.
8. Record the real results (exact versions and command output) in `README.md`.

## Known version-related risks to watch for

- Vitest 5 does not look for a config file in parent folders, so each workspace has its own
  `vitest.config.ts` (already the case here).
- TypeScript 6 defaults differ from 5 (for example `types` and `rootDir`); the tsconfig files set
  `types` and `rootDir` explicitly.
- Mongoose 9 and the bundled MongoDB driver: `connection.transaction()` and `openUri()` are used in
  `Backend/src/db`; the integration test exercises them against a real replica set.
- `tsx watch --env-file-if-exists=.env`: the flag is forwarded to Node; Node 24 supports it.

