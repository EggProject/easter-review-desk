# @easter-review-desk/upgrade-checks

The NAS installer uses `@easter-review-desk/upgrade-checks/upgrade-checks` for DSM requests,
project checks and reachability. Get settings and reporting through
`@easter-review-desk/deployment-settings`.

## Layout

- `src/dsm` signs in, handles DSM responses and calls File Station and Container Manager.
- `src/deploy` checks existing projects and polls for completion within the configured limits.
- `src/tailnet` checks reachability. Keep real network calls at the service boundary.
- `test/upgrade-checks.test.ts` checks polling and session expiry through the public entry point.

Use the Effect test clock for waits. Keep DSM operations read-only during inspection.
Never expose credentials in a report or use a live NAS in a test.

## Checks

Follow the [repository rules](../../AGENTS.md) and [review guide](../../REVIEW.md).
Run focused checks from this package through `mise exec -- bun run` with `build`, `test`,
`typecheck` or `lint`. The integration tests in `apps/deploy/test` exercise the installer
against a local DSM fixture and recorded Docker and Git calls.
