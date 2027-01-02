# @easter-review-desk/ui-inbox-preview

The preview of the selected inbox review in Effect UI. It composes the public
`@easter-review-desk/ui-inbox-badges` entry with the shared badge, button,
item, keyboard hint and scroll area packages, and reproduces the original
preview: the title with its interactive badges, the question, the prepared
preview screenshots, the options with the recommended badge, the newest
comment with its waiting text and the open button with its Enter hint. The
package has no translations, no network access, no Chrome dependency and no
runtime. The caller supplies the domain review, the prepared screenshots,
every localized text and handles every reported intent.

## Files

- `src/inbox-preview.ts` is the public entry: the screenshot, label, props
  and event schemas and the `InboxPreview` component.
- `src/inbox-preview.css` holds the scoped styles.
- `test/inbox-preview.test.ts` mounts the real preview and checks the DOM,
  the composed badges, the conditional sections and the typed events.

## Public entry

`@easter-review-desk/ui-inbox-preview/inbox-preview` exports:

- `InboxPreviewScreenshot`: `{ id, src, alt }`, one preview image the caller
  prepares from the review's shots, with the translated alt text. The caller
  selects the shots with `reviewThumbs(review, limit)` from
  `@easter-review-desk/review-state/lib/review-view` using the configured
  preview limit, and formats each alt text with the localized screenshot
  label.
- `InboxPreviewLabels`: `{ preview, options, recommended, latestNote, open,
  enter, badges }`. `preview` is the accessible name of the section,
  `options` names the options group, `recommended` labels the recommended
  option badge, `latestNote` heads the newest comment, `open` labels the open
  button, `enter` is the keyboard hint's accessible text, and `badges` is
  the `InboxBadgesLabels` of the displayed review.
- `InboxPreviewProps`: `{ review, labels, screenshots, latestWaiting? }`.
  `review` is the domain `Review`. `latestWaiting` is the localized waiting
  text of the newest comment, prepared by the caller with `waitingLabel`.
- `InboxPreviewEvents`, a tagged enum of:
  - `RequestedOpenReview({ reviewId })` when the open button is pressed.
  - `RequestedIssueFilter({ issueKey })` and
    `RequestedSessionFilter({ sessionId })`, forwarded from the interactive
    badges of `InboxBadges`.
- `InboxPreview`, the schema-backed component. It starts no request; the
  parent opens the review or applies the filter.

## Behaviour

The root is a `<section>` with the preview class and the accessible name
`labels.preview`, holding the shared `ScrollArea` with its own class. The
scroll content is the original column: a header with the review title and the
public `InboxBadges` in interactive mode, the review question paragraph, a
two-column screenshot grid only when at least one screenshot is supplied, an
option group only when the review has options, the newest comment block only
when the review has comments, and the open button.

Each option is an outline shared `Item` with the shared `ItemContent`, the
option label as `ItemTitle`, its description paragraph and, when the option is
recommended, a secondary shared `Badge` with `labels.recommended`. The
newest comment uses the last entry of `review.comments`; it shows the
`labels.latestNote` heading, the comment text with preserved line breaks and,
when supplied, the waiting paragraph with `latestWaiting`.

The open button is the shared default `Button` with `labels.open` followed by
the shared `Kbd` marked `data-icon="inline-end"`. The hint contains the
visually hidden Enter glyph `⏎` (`aria-hidden="true"`) and the accessible
`labels.enter` text, matching the original key hint. Pressing the button
reports `RequestedOpenReview` with the review id; the button starts no
network request.

## Styles

`@easter-review-desk/ui-inbox-preview/inbox-preview.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared badge, button, item, keyboard hint and scroll area
packages; TypeScript sources never import CSS. Selectors stay within the
package's `.review-desk-inbox-preview-*` classes and the shared scroll area
slots nested under the preview scroll class. The rules reproduce the full
height and minimum width, the scroll content's column gap and padding, the
header gap, the heading and paragraph resets, the two-column 16:9 cover
screenshot grid with its medium corner radius, the newest comment column and
preserved whitespace, the self-starting open button with its trailing padding
when the hint is present, the hint's small translation and the visually
hidden hint text. No literal colour and no global selector is added.

## Usage

```ts
const newest = review.comments.at(-1)

InboxPreview(h, {
  props: {
    review,
    labels: {
      preview: t("navigation.list.preview"),
      options: t("navigation.list.options"),
      recommended: t("navigation.list.recommended"),
      latestNote: t("navigation.list.latestNote"),
      open: t("navigation.open"),
      enter: t("key.enter"),
      badges: {
        kind: kindLabel(review.kind, t),
        filterIssue: t("navigation.list.filterIssue", {
          issueKey: review.issueKey
        }),
        filterSession: t("navigation.list.filterSession", {
          sessionId: review.sessionId
        }),
        waiting: waitingLabel(review.createdAt, state.now, t),
        ...(latestRound === undefined
          ? {}
          : { round: t("navigation.list.round", { number: latestRound.n }) }),
        status: statusLabel(review.status, t),
        mismatch: t("navigation.list.mismatch")
      }
    },
    screenshots: reviewThumbs(review, config.thumbnails.preview).map((shot) => ({
      id: shot.id,
      src: shot.src,
      alt: t("navigation.screenshot", { width: shot.width })
    })),
    latestWaiting: newest === undefined
      ? undefined
      : waitingLabel(newest.at, state.now, t)
  },
  onEmit: {
    RequestedOpenReview: ({ reviewId }) =>
      Message.RequestedOpenReview({ reviewId }),
    RequestedIssueFilter: ({ issueKey }) =>
      Message.RequestedIssueFilter({ issueKey }),
    RequestedSessionFilter: ({ sessionId }) =>
      Message.RequestedSessionFilter({ sessionId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real preview. They cover the
title, composed interactive badges, question, screenshots with src and alt,
options with the recommended badge, newest comment with multiline text and
waiting text, the open button with its key hint, the forwarded badge filter
events and open request, the empty screenshot, option and comment states, and
the newest-comment selection without a waiting text. Run the focused test from
this package with `mise exec -- bun run test`.
