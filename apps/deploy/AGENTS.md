# @easter-review-desk/deploy

The Docker images, the Compose files and the Synology NAS installer of Review Desk. It lives in
`apps/deploy`, and its manifest name is `@easter-review-desk/deploy`.

## Purpose

Review Desk runs from one Docker image. Locally one `docker compose` command starts it with its
backup. On a Synology NAS one command packages the images and installs or updates the Container
Manager project through the DSM Web API, without SSH. Every value that differs per installation is
in an env file; the NAS settings file lives outside the repository.

## Owns

- `docker/Dockerfile` (with `docker/Dockerfile.dockerignore`): the app image, built from the
  repository root for the configured platform. It runs as a non-root user.
- `docker/backup/Dockerfile`: resticker with `sqlite3` for the online SQLite backup and the
  PostgreSQL 17 client for `pg_dump`. The Alpine release of the base has no newer client, so the
  PostgreSQL image stays at major 17; `test/compose/postgres-version.test.ts` checks it.
- `docker/compose.yaml`, `docker/local.env` and `docker/local.restic.env`: the local run on
  `127.0.0.1`. The local restic and PostgreSQL passwords are fixed development values, not secrets.
- `docker/compose.postgres.yaml`: the local overlay that adds PostgreSQL on a named volume, with no
  published port, the app after `pg_isready` and a `pg_dump` backup.
- `docker/compose.nas.yaml` and `docker/tailscale/serve-*.json`: the NAS templates the packager fills.
  `docker/compose.nas.postgres.yaml` is the complete template the packager chooses for `DB=postgres`.
- `docker/nas.env.example`: every key of the NAS settings file with its explanation.
- `src/`: the NAS command (TypeScript and Effect).

## Does not own

- The server and its behaviour: `@easter-review-desk/server`. The image runs
  `apps/server/src/main.ts` with the server's own `config.json`.
- The web app: `@easter-review-desk/web`. The image holds its production build.
- The browser suite `docker-deploy`: `@easter-review-desk/test-kit`.

## Layout

- `src/main.ts` starts the command; `src/cli` defines it and maps errors to exit codes.
- `src/config` reads and checks the NAS settings file (`env-file.ts`, `nas-fields.ts`,
  `nas-config.ts`, `read.ts`).
- `src/compose` fills the templates and reads the filled compose model.
- `src/package` builds and saves the images, reads the image archive, keeps the secret files and
  assembles the package folder.
- `src/dsm` is the DSM Web API: the client, the sign-in, File Station, images and projects.
- `src/deploy` runs `--check`, the install and the update, and holds the polling helper.
- `src/terminal` asks the operator and prints the progress; `src/process` runs local commands.
- `test/` mirrors `src/`; `test/support` holds the fake DSM, the fixtures and the scripted terminal.
- `test/docker` holds the real Docker checks (`*.docker.ts`) that only `test:docker` runs; CI does not
  select them, because they build images and start containers on the local engine.

## Commands

Run the package commands below from `apps/deploy`.

- The whole test suite: `bun run test`. It uses a fake DSM (a local HTTPS server), stub
  `docker` and `git` commands on `PATH` and the local `openssl` and `tar`.
- The Docker checks: `bun run test:docker`. They build the images and start real containers with
  the local Docker engine; they are not part of `test`.
- The NAS command: `bun run nas -- --config <file>` (or `REVIEW_DESK_NAS_CONFIG=<file>`), with
  `--check`, `--no-build` and `--insecure-tls`.
- Typecheck: `bun run typecheck`. Lint: `bun run lint`. Build: `bun run build` (a placeholder).

The guides are [docs/deployment/docker.md](../../docs/deployment/docker.md) and
[docs/deployment/synology.md](../../docs/deployment/synology.md).

## Package settings

Edit [config.json](config.json). [src/settings.ts](src/settings.ts) decodes it with Effect Schema;
every field is required and unknown keys fail.

- `version` is the CLI version. `configVariable` names the environment variable that gives the
  settings file when `--config` is missing.
- `sources` are the Dockerfiles, templates and the local env files, relative to this package.
  `nasPostgresCompose` is the NAS template for `DB=postgres`; `localEnv` gives the local PostgreSQL
  password that the packager refuses.
- `output` names the files of the package folder. `directoryMode` (448, that is 0700) and
  `secretMode` (384, that is 0600) are the permission bits; `passwordBytes` is the length of the
  generated restic and PostgreSQL passwords in random bytes (16 to 64). `postgresPassword` names the
  PostgreSQL password file, which exists only with `DB=postgres`.
- `nas.pgDumpMajor` matches the backup Dockerfile client and caps the server version accepted by the installer.
- `nas.serveFolder` is the folder under `NAS_DIR` that holds the two serve files.
- `template.passthrough` lists placeholders that the container resolves itself (`TS_CERT_DOMAIN`).
- `dsm.entry` is the Web API path and `dsm.session` the session name of the sign-in.
- `waits` gives the query interval in milliseconds and the number of queries for the image after
  code 117 (`image`), the stop (`stopped`) and the running project (`running`). The DSM has no
  event for these, so the installer queries; past the last query it stops with a named error.

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- No deployment value in code, in the Compose files or in the Dockerfiles: it comes from the env
  file. The NAS settings of a real installation never enter the repository.
- No `as` casts. DSM answers, the image archive and the filled compose model are decoded with Schema.
- A secret never reaches the output, the uploaded compose file or a command line. The password
  is asked on every run and kept only in memory.
- Tests fake the DSM and stub `docker` and `git`; a wait is driven by the test clock.
