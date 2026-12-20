# arrival-notification

The suite proves that a newly observed waiting review raises one system notification with its
title and session ID where the browser permits it, that the Várakozók badge grows by one in every
case, and that the open screen, the selection and the foreground window stay.

```sh
bun run browser arrival-notification
```

The pinned Chrome run uses [arrival-notification.json](../../config/arrival-notification.json).
Its `probeBase` also sets the live-state bundle path.
By default it writes `unchanged-view.png`,
`counter-only.png` and `notification-open.png` into `docs/evidence/issue-43/`.

The owner checks the operating system notification on the live app.
