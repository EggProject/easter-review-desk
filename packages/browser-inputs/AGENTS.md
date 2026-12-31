# @easter-review-desk/browser-inputs

Use this package in CI and tests to find the files a Chrome suite reads.
The suite inventory stays in `packages/test-kit/browser`. Pass the probe, evidence
paths and display limits from `scripts/browser/fixture-settings.ts` to `importedInputs`.

- `src/browser-inputs.ts` resolves workspace exports and relative module paths.
- `src/inputs.ts` follows imports, generated browser projects, child processes and asset reads.
- `src/fixture-assets.ts` selects sample files from the recorded scenarios and decoded settings.
- `src/suites.ts` discovers Playwright suites. `src/mock-tasks.ts` models Turbo selection in tests.

Keep application code out of the import graph. Declare each runtime read in the
test input ledger. Update the Chrome task inputs and registration tests together.
Test an omitted input and a changed snapshot in `test` or the consuming CI tests.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
