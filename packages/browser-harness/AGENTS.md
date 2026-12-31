# @easter-review-desk/browser-harness

Use this package to launch a test process or control a real Chrome session.

- `src/browser-harness.ts` starts a process from the repository root.
  The child sends one JSON line when ready. Always await `stop()` during teardown.
- `src/browser` contains Chrome, extension, login and rendering helpers.
  Supply the reader account from the test. The root script `scripts/browser/accounts.mts` creates it.
  The installation CLI uses the test kit's probe pages.
- `src/effect` manages temporary directories and reads expected results.
  `src/config.ts` validates this package's shared settings.

Keep application assembly in the application tests. Use loopback listeners and
isolated profiles. Remove temporary files and processes on success and failure.
Keep process tests in `test`. Exercise Chrome behavior in the owning Playwright suite.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
