# @easter-review-desk/ui-inbox-badges

The state badges of an inbox review in Effect UI. The package reproduces the
badge row of the original inbox list and preview: the kind, issue, session,
waiting time, latest round when the review has more than one round, the status
when it is not waiting for the user, and the width mismatch warning. The
package has no translations, no network access, no Chrome dependency and no
runtime. The caller supplies the domain review, every localized label and
handles the reported filter intents.

## Public entry

`@easter-review-desk/ui-inbox-badges/inbox-badges` exports:

- `InboxBadgesLabels`: `{ kind, filterIssue, filterSession, waiting, round?,
  status, mismatch }`, the localized label texts. `filterIssue` and
  `filterSession` are the accessible names of the two interactive badges;
  `round` is the formatted latest round label, required when the review has
  more than one round.
- `InboxBadgesProps`: `{ review, labels, interactive? }`. The review is the
  domain `Review`. When `interactive` is true the issue and session badges are
  buttons; otherwise every badge is static.
- `InboxBadgesEvents`, a tagged enum of
  `RequestedIssueFilter({ issueKey })` and
  `RequestedSessionFilter({ sessionId })`. The parent applies the filter and
  starts the request; the component starts nothing itself.
- `InboxBadges`, the schema-backed Effect UI component. Call it with `h`,
  `props` and the optional `onEmit` handlers for the two events.

The badges keep the original order and variants: kind as `secondary`, issue
and session as `outline`, waiting time as `outline`, the latest round as
`outline`, status as `secondary`, and width mismatch as `destructive`. The
width mismatch warning comes from `reviewWarnings` in
`@easter-review-desk/review-state/lib/review-view`. Static badges use the
shared `Badge`; the interactive badges are native `button type="button"`
elements carrying the shared badge class, slot and outline variant, because
the shared `Badge` builder renders spans and links only.

## Styles

`@easter-review-desk/ui-inbox-badges/inbox-badges.css` holds the scoped
styles. The integrator loads it after the active theme and after the shared
badge stylesheet; TypeScript sources never import CSS. Selectors stay within
the package's `.review-desk-inbox-badges*` classes. The row keeps the original
wrapping and gap, and the interactive button resets the browser appearance
without introducing a literal colour or a global selector.

## Usage

```ts
InboxBadges(h, {
  props: {
    review,
    interactive: true,
    labels: {
      kind: kindLabel(review.kind, t),
      filterIssue: t("navigation.list.filterIssue", {
        issueKey: review.issueKey
      }),
      filterSession: t("navigation.list.filterSession", {
        sessionId: review.sessionId
      }),
      waiting: waitingLabel(review.createdAt, state.now, t),
      ...(latest === undefined
        ? {}
        : { round: t("navigation.list.round", { number: latest.n }) }),
      status: statusLabel(review.status, t),
      mismatch: t("navigation.list.mismatch")
    }
  },
  onEmit: {
    RequestedIssueFilter: ({ issueKey }) => Message.RequestedIssueFilter({ issueKey }),
    RequestedSessionFilter: ({ sessionId }) =>
      Message.RequestedSessionFilter({ sessionId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component. They cover the
static and interactive rows, every conditional badge, the shared badge slots
and variants, and both emitted filter events. Run the focused test from this
package with `mise exec -- bun run test`.
