# seeaassoonnss

A single-author Next.js app (served under `/seasons`) that lays out one period of life as one public page. Vercel deploys `main` to seeaassoonnss.app.

## Conventions

- Commit subjects name the area first: "Area: what changed" ("Editor: …", "Series: …").
- `docs/requirements.md` is the product spec, with a decision log. Read it before changing how a season behaves. If a change contradicts the spec or changes something it describes, ask whether the doc should be updated, and how.

## Before you commit

Run `npm run lint` (the type check), `npm test`, `npm run test:e2e` and `npm run build`, and commit only once they pass. CI also builds with no environment variables set, as a fresh fork does, so keep the build free of required env vars; and it runs `npm run seed` twice against Postgres, so the seed must leave an existing demo season alone.

## Tests

- `npm test` covers pure logic (`test/*.test.ts`).
- `npm run test:e2e` drives the real editor and reader with mouse, keys and scrolling, on fixture seasons in `src/app/e2e` (served only when `E2E=1`). Stop any dev server first; the tests start their own on port 3100.
- Anything that works through clicks, drags, keys or scrolling gets a browser test when it is built or fixed, so it cannot ship broken again.

## Database

Add a schema change as a new numbered file in `db/migrations/`. Each file is applied once, by name, so leave applied files as they are. `vercel-build` runs the migrations against production when `main` deploys.

To run locally (`.env.local`, a Neon dev branch, passkeys), follow README → "Run it locally".

## Shipping fixes

The owner wants fixes live without being asked each time. Once a fix passes the checks above and is committed on the working branch, merge it into `main` and push. Then say what went live. This covers fixes and small improvements.

## Ask first

Ask first for anything risky or hard to undo: database migrations that change or drop data, changes to sign-in or passkeys, or large rewrites.
