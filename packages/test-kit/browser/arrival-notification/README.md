# arrival-notification

The suite proves that a newly observed waiting review raises one system notification with its
title and session ID where the browser permits it, that the Várakozók badge grows by one in every
case, and that the open screen, the selection and the foreground window stay.

```sh
bun run browser arrival-notification
```

The suite runs in the pinned Chrome container and writes `unchanged-view.png`,
`counter-only.png` and `notification-open.png` into `docs/evidence/issue-43/`.

## The operating system's notification on the host

The container has no desktop that shows Chrome's notifications, so `notification.png` is taken on
the host with a desktop controller. This command starts the same scene in a visible Chrome window
on the host: the desk on the loopback address `127.0.0.1` with notifications granted, a second window in the
foreground, and one new waiting review titled „Lapozó nyíl a termék-körhintán” from the session
`worker-27`.

```sh
bun packages/test-kit/browser/arrival-notification/host-scene.ts
```

Run it from the repository root. It needs Playwright's Chromium on the host
(`bunx playwright install chromium` in `packages/test-kit`), and Chrome needs the operating
system's permission to show notifications. When the badge shows 1, the command prints one JSON
line with the review ID; take the screenshot of the notification then, and stop the scene with
Ctrl+C, which closes Chrome, stops the server and removes the temporary folder.
