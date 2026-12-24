# @easter-review-desk/deploy

The Docker images, the Compose files and the Synology NAS installer of Review Desk. It lives in
`apps/deploy`, and its manifest name is `@easter-review-desk/deploy`.

## Purpose

Review Desk runs from one Docker image. Locally one `docker compose` command starts it with its
backup. On a Synology NAS one command packages the images and installs or updates the Container
Manager project through the DSM Web API, without SSH. The NAS settings come from an optional file
outside the repository, from questions with the `config.json` defaults, and on an update from the
`nas.env` the last install stored in the project folder. NAS installs use PostgreSQL. Local Docker still supports both
SQLite and PostgreSQL. The installer generates application, backup and database credentials in
a private temporary folder on first install. The operator adds two separate one-off Tailscale keys
to `tailscale.env` directly on the NAS.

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
- `docker/compose.nas.postgres.yaml` and `docker/tailscale/serve-*.json` define the NAS project
  with PostgreSQL, separate Desk and HTML hosts and persistent Tailscale state.
- `docker/nas.env.example` documents the supported NAS settings. Keep the example free of secrets.
- `src/`: the NAS command (TypeScript and Effect).
- `build-images.ts`: the image build check behind `bun run build`.

## Does not own

- The server and its behaviour: `@easter-review-desk/server`. The image runs
  `apps/server/src/main.ts` with the server's own `config.json`.
- The web app: `@easter-review-desk/web`. The image holds its production build.
- The browser suite `docker-deploy`: `@easter-review-desk/test-kit`.

## Layout

- `src/main.ts` starts the command. `src/cli` defines the Commander interface, localized help and exit codes.
  The root command directory (`bun run help --parameters`) reuses the installer options.
- `src/i18n` and `locales/` support English output by default and Hungarian with `--lang hu`.
  Preserve operator input, paths and other data when translating messages.
- `src/config` holds the NAS settings: the keys and their checks (`nas-fields.ts`, `nas-config.ts`),
  the file and the stored text (`env-file.ts`, `read.ts`, `stored.ts`), the refused secret keys
  (`secret-keys.ts`), the defaults and explanations (`defaults.ts`, `help.ts`), the questions
  (`ask.ts`, `complete.ts`) and the conflict with the stored settings (`conflict.ts`).
- `src/compose` fills the templates and reads the filled compose model.
- `src/package` makes the work folder (`work.ts`), generates the missing secrets, builds and saves
  the images, reads the image archive and fills the files to upload.
- `src/dsm` is the DSM Web API: the client, the sign-in, File Station, images and projects.
- `src/deploy` runs `--check`, the install and the update: the project folder check, the settings
  of the run, the Tailscale check, and the polling helper.
- `src/guide` holds the numbered operator steps (DSM, File Station, Container Manager, Tailscale
  admin) with the concrete values, and prints them; `src/tailnet` checks whether an address answers.
- `src/terminal` handles Inquirer prompts, piped input and progress messages. Keep interactive
  dependencies at the terminal boundary and exercise both languages with the fake terminal.
  `src/process` runs local commands.
- `test/` mirrors `src/`; `test/support` holds the fake DSM, the stub `docker` and `git`, the
  fixtures and the scripted terminal. `test/goldens` holds the recorded installer output; `vitest -u`
  writes it, CI only compares.
- `test/docker` holds the real Docker checks (`*.docker.ts`) that only `test:docker` runs; CI does not
  select them, because they build images and start containers on the local engine.

## Commands

Run the NAS installer from the repository root. Set `CONFIG` to the absolute path of a settings
file outside the repository, then run `mise exec -- bun run deploy:synology --lang hu --config "$CONFIG"`.
Omit `--lang hu` for English.
Without `--config`, the installer reads `REVIEW_DESK_NAS_CONFIG` if set and prompts for missing values.

Use `mise exec -- bun run deploy:synology --help` for help without a NAS connection. The installer must leave
its work directory untouched on help. Use `--check` for read-only inspection. `--insecure-tls` disables
DSM certificate verification with an empty certificate name. `--funnel` enables public HTTPS for both
hosts and persists `ACCESS=public`. Keep new installations private by default.

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The commands below use `apps/deploy` as the working directory and `mise exec --` outside Docker.

- The whole test suite: `bun run test`. It uses a fake DSM (a local HTTPS server), stub
  `docker` and `git` commands on `PATH`, a fake address check and the local `openssl` and `tar`.
- The Docker checks: `bun run test:docker`. They build the images and start real containers with
  the local Docker engine; they are not part of `test`.
- Typecheck: `bun run typecheck`. Lint: `bun run lint`. Build: `bun run build` builds both images with the
  installer's commands and `config.json` defaults, then removes them. It needs a Docker engine. CI runs it once
  whenever an input of the images changes, so a Dockerfile that no longer builds blocks the merge.

The guides are [docs/deployment/docker.md](../../docs/deployment/docker.md) and
[docs/deployment/synology.md](../../docs/deployment/synology.md).

## Mandatory cleanup

Use the local launcher in [the Docker guide](../../docs/deployment/docker.md) for both databases.
A build owns a private Buildx builder and releases it with its state after the build, including on failure
or handled interruption. Keep the local service images. NAS packaging removes only its own labelled
temporary tags after saving the archive. An existing tag stops packaging before a build.
The installer reserves a date-and-commit tag on the daemon with an empty labelled volume.
Verify the owner after creation and again before removal. A competing installer leaves the volume alone. Each install
removes its own temporary directory after the last consumer, including secrets and the local archive.
Keep deployed files and data. Tests isolate their scratch files and remove their own stack and images.
Run Docker tests through `bun run test:docker`. The launcher gives Vitest a private temporary directory
and process group. Workers record builders, Compose projects and image owners before creation.
After Vitest exits the launcher signals any remaining group members. If it cannot confirm the group
has exited, it reports the group ID and keeps the scratch directory and records for manual recovery.
Once the group is gone it releases outstanding resources, then removes the directory. On Docker
cleanup failure it preserves only the outstanding records at the reported path.
Report cleanup failures with exact resource names. Follow the [root cleanup rule](../../AGENTS.md).

## Package settings

Edit [config.json](config.json). [src/settings.ts](src/settings.ts) decodes it with Effect Schema;
every field is required and unknown keys fail.

- `version` is the CLI version. `configVariable` names the environment variable that gives the
  optional settings file when `--config` is missing.
- `sources` are the Dockerfiles, the templates and the example settings, relative to this package.
  `nasPostgresCompose` is the only NAS template. Reject SQLite on the NAS before writing.
- `output` names the work folder under the system temp folder (`workFolder`) and the files in it
  and in the project folder; `settings` is the stored `nas.env`. `directoryMode` (448, that is
  0700) and `secretMode` (384, that is 0600) are the permission bits; `passwordBytes` is the length
  of the generated secrets in random bytes (16 to 64). `postgresPassword` names the database password
  file and `tailscaleEnv` the operator-managed key file.
- `secretKeys` are the keys the settings file and the command line refuse.
- `defaults` are the values the questions offer; `${KEY}` is filled from a value asked before.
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
- No deployment value in code, in the Compose files or in the Dockerfiles: it comes from the NAS
  settings. The NAS settings of a real installation never enter the repository, and the installer
  writes nothing into the checkout.
- No `as` casts. DSM answers, the image archive and the filled compose model are decoded with Schema.
- Reject secrets in CLI arguments and settings. Only the initial restic password may appear once
  in terminal output after successful upload. The two-factor code is visible while the operator types
  it, and the DSM password stays hidden. Keep DSM authentication in memory only.
- Create the empty `TS_AUTHKEY` (Desk) and `TS_AUTHKEY2` (HTML) entries only when the NAS key
  file is absent. Never download or overwrite the keys. Preserve both nodes’ state across updates.
  Stop an update if an existing project has lost its app, restic or PostgreSQL secret.
- Check that the operator prepared the data directory before installation. Its write permissions
  belong in the NAS preparation guide. Keep the actual credentials and host names out of evidence.
- Every step the operator does by hand is a numbered guide in `src/guide` with the concrete values,
  checked afterwards where the DSM or the address check can tell.
- Tests fake the DSM and stub `docker` and `git`; a wait is driven by the test clock.
