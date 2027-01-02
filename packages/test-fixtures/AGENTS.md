# @easter-review-desk/test-fixtures

Use this package for sample data and scoped test listeners.
Application tests supply storage, identity, handlers and the protocol version.

- `src/test-fixtures.ts` validates the shared MCP upload and expected decision.
- `src/server` builds requests, archives, sample records and fixture responses.
- `src/browser` prepares uploads, browser accounts and scenario settings.
  The test builds of the web and extension clients use `browser/controls` to
  resolve a language and mount the dialog, basic controls or complex examples with BrowserHost.
  The reference controls use the same labels. Import `browser/controls.css` after the active theme.
  Keep Chrome storage and React in the clients. The complex examples use the local recording.
  Let its native playback events update the controls and release the listeners on unmount.
- `src/prototype`, `src/review-flows` and `src/extension-flows` consume the test kit's samples.

Keep application imports out of this package. Pass each service or handler at
the test boundary. Decode external data and declare each file read at runtime.
Keep fixture tests in `test`. Check the real server and browser behavior in their owning suites.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
