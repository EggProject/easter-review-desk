# @easter-review-desk/deployment-settings

The installer, image builder and upgrade checks read validated settings from
`@easter-review-desk/deployment-settings/deployment-settings`. The deploy application
supplies the settings and source directory. Keep application paths out of this package.
The installer imports the command and terminal adapter from
`@easter-review-desk/deployment-settings/cli`. Keep Commander and Inquirer out of the
settings entry point so image builds and upgrade checks can run without them.

## Layout

- `src/settings.ts` decodes deployment settings. `src/paths.ts` binds sources to the supplied directory.
- `src/config` reads NAS files, asks for missing settings and rejects secrets and conflicts.
- `src/cli.ts` exports the installer command. `src/cli` contains the commands and help.
  `src/terminal/prompt.ts` defines the prompt service and `src/terminal/prompt-layer.ts`
  supplies its terminal implementation. `src/i18n`, `src/locales`, `src/terminal` and `src/guide`
  supply prompts and instructions in English and Hungarian. Preserve operator input in both languages.
- `src/compose` fills templates and reads Compose models. `src/process` runs local commands.
- `src/deploy` coordinates inspection, installation and updates. Supply image and DSM operations
  through `src/deploy/operations.ts`. Keep `--check` read-only and preserve stored credentials.
- `test/deployment-settings.test.ts` covers settings, keys, share paths and CLI exit codes.

## Checks

Follow the [repository rules](../../AGENTS.md) and [review guide](../../REVIEW.md).
Run focused checks from this package through `mise exec -- bun run` with `build`, `test`,
`typecheck` or `lint`. The integration tests in `apps/deploy/test` exercise the installer
against a local DSM fixture and recorded Docker and Git calls.
