# Push Padel

Private padel tracker for a friend group: passkey signup, post-session match logging, rotating doubles teams, and sequential lifetime ELO.

## Stack

- React + TypeScript, built with Vite
- Hono for the API, in the same process that serves the app
- Prisma + Postgres
- Passkey auth via WebAuthn (`@simplewebauthn/*`)
- Docker Compose in production
- exe.dev VM deployment with Caddy reverse proxy
- Start script: `prisma migrate deploy`, then the server in `dist/server`

## Local setup

```bash
cp .env.example .env
npm install
npm run prisma:migrate -- --name init
npm run dev
```

`npm run dev` serves the app and the API on port 3000, and reloads both after a change.

Passkeys work on `localhost` locally. In production they require HTTPS.

## Code quality

```bash
npm run lint
npm run format:check
npm run format
npm run typecheck
npm test
```

The tests need Postgres. They use the database in `TEST_DATABASE_URL`, by default `push_padel_test` on the local development server (`docker compose -f docker-compose.dev.yml up -d`), and empty it first.

Install the Git hook once per clone:

```bash
npm run hooks:install
```

Lefthook then runs `oxlint` and `oxfmt --check` on `pre-push`.

## Deployment

Production is live at:

```text
https://push.vhtm.eu
```

Production deployment is configured for the existing exe.dev VM `vhtm-eu`. Pushes to `main` deploy automatically through the self-hosted GitHub Actions runner on that VM.

See [`deploy/README.md`](deploy/README.md) for architecture, VM paths, Caddy config, secrets, deploy flow, and ops commands.

## Current MVP scope

- Users sign up/sign in with passkeys, under a name.
- Sessions are logged after they happen.
- Each session can have multiple ordered matches.
- Ratings update sequentially after every match using doubles ELO.

## Local data and sync

Every screen reads from a copy of the data on the device, and every edit shows right away, with or without a connection. People never see a sync status.

- The server sends everything a device needs in one snapshot (`src/server/sync.ts`), and only when the version changed. Triggers raise the version with every change to a synced table, including ones made in `psql`. A new synced table needs a trigger too.
- An edit goes into a queue in IndexedDB (`src/sync/storage.ts`) and is sent in order (`src/sync/engine.ts`). Until the server confirms it, `src/sync/applyEdit.ts` applies it on top of the snapshot. It has to give the same result as the server's version, which `tests/server.test.ts` checks.
- Each edit has an id, and the server remembers the ones it applied, so sending one again is safe.
- When the server rejects an edit, it's undone on the device and the person sees why.
- Edits can wait on a phone for weeks, so the server has to keep accepting the edits in `src/sync/protocol.ts` as they are. When the shape of a snapshot changes, raise `SNAPSHOT_FORMAT`.
- A service worker (`src/serviceWorker.ts`) lets the app open without a connection. It also means that going back to a release from before it needs a service worker that removes this one: deploy once with `selfDestroying: true` in `vite.config.ts` first.
- Logging in and out, registering and changing your email need a connection.

## Calendar invites

Players can add an email under Settings. Everyone with one gets a calendar invite for each upcoming session they're in, an update when its date, time, length, venue or court changes, and a cancellation when they're taken off it or it's deleted.

- Booking, editing, deleting or changing the players of a session, and changing your email, schedule `src/server/invites/sync.ts` for that session. It compares the session with what each address last received (`SessionInvite`) and sends the difference. It waits until the session has been left alone for two minutes, because the edit sheet saves every field as it changes. On startup it catches up on every session, in case a restart interrupted a wait.
- Invites are built with `ical-generator` and `nodemailer` (compose only), and sent from `push@vhtm.eu` through Fastmail's JMAP API, via the `fastmail-send` exe.dev integration. See [`deploy/README.md`](deploy/README.md#calendar-invites).
- A failed send is retried five minutes later, unless Fastmail may have sent it (no clear answer), so nobody gets the same email twice. At most 25 emails go out per day.
- Sessions from the past week only get updates and cancellations for invites already out, e.g. when a date is corrected after the game.
- Without `FASTMAIL_BASE_URL`, invites are logged instead of sent locally, and off in production.

Future idea: a personal `webcal://` feed per player, for anyone who'd rather not give an email.
