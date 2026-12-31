# @easter-review-desk/image-build

The NAS installer, local Compose launcher and CI use
`@easter-review-desk/image-build/image-build` for isolated Docker builds.
The deploy application supplies settings through `@easter-review-desk/deployment-settings`.

## Layout

- `src/build-images.ts` selects image settings for CI. Both CI and installation use
  `src/package/images.ts` for Dockerfiles, contexts, platform selection and inspection.
- `src/package` owns private work folders, credentials, tag reservations, packaging and archive checks.
- `src/process` runs Docker and manages the builder. `src/terminal` displays progress.
- `test/image-build.test.ts` checks the public tag and builder operations.

Release each builder, reservation and temporary file on every exit. Check ownership before
removing a tag. Preserve other builds and the operator's previous files.

## Checks

Follow the [repository rules](../../AGENTS.md) and [review guide](../../REVIEW.md).
Run focused checks from this package through `mise exec -- bun run` with `build`, `test`,
`typecheck` or `lint`. The integration tests in `apps/deploy/test` exercise the installer
against a local DSM fixture and recorded Docker and Git calls.
