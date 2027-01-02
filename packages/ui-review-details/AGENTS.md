# @easter-review-desk/ui-review-details

The review history of a review in Effect UI: the comments list and comment
form, the rounds list with their decisions, and the facts list. It replaces
the React `ReviewComments`, `ReviewRounds` and `ReviewFacts` of the review
details component over the shared `@easter-review-desk/ui-avatar`,
`@easter-review-desk/ui-badge`, `@easter-review-desk/ui-button`,
`@easter-review-desk/ui-field`, `@easter-review-desk/ui-item`,
`@easter-review-desk/ui-textarea` and `@easter-review-desk/ui-tooltip`
packages. The package has no copy of its own, no network access, no Chrome
dependency and no runtime. It carries no translations: the caller supplies
every localized text and handles every event.

## Files

- `src/history.ts` holds the entry schemas and the pure order rules:
  - `ReviewCommentEntry`: `{ id, author, text, at, waiting }`. `author` is
    the domain comment author (`"agent"` or `"user"`), `at` the comment
    timestamp used only for ordering, and `waiting` the caller's localized
    waiting text.
  - `ReviewRoundDecision`: `{ label, notes }`, the localized outcome label
    and the decision note lines. The caller builds the lines the way the
    original `DecisionNotes` did: the batch note lines when the round has a
    batch, otherwise the single note when it is nonempty, otherwise none.
  - `ReviewRoundEntry`: `{ n, title, sent, summary, decision? }`, with the
    localized round title and sent line and the optional decision.
  - `commentEntriesInOrder(comments)` returns the comments oldest first by
    `Date.parse(at)`, keeping the input order for equal timestamps.
  - `roundEntriesInOrder(rounds)` returns the rounds in the reverse order of
    `review.rounds`, newest first. Neither function changes its input.
- `src/review-details.ts` is the public entry: the label, props and event
  schemas, the `ReviewComments` component and the `ReviewRounds` and
  `ReviewFacts` view functions.
- `src/review-details.css` holds the scoped styles.
- `test/review-details.test.ts` mounts the real components in a parent
  harness and checks the rendered DOM, the events and the pure order rules.

## Public entry

`@easter-review-desk/ui-review-details/review-details` exports:

- The entry schemas and types of `src/history.ts`, and the two order
  functions, also for a caller that prepares entries or tests them.
- `ReviewAuthorLabels`: `{ agent, user, initials }`, the accessible names
  of the two authors and the user's fallback initials.
- `ReviewDetailsPopup`: optional `sideOffset` and `alignOffset` pixel
  values from the caller's configuration, matching the shared popup
  settings; pass `config.popup`.
- `ReviewCommentsLabels`: `{ addComment, commentScope, commentHint, send,
  author }`. `commentScope` names the info button, `commentHint` is the
  tooltip text.
- `ReviewCommentsProps`: `{ comments, labels, text, sending?, popup? }`.
  `text` is the controlled comment text; `sending` defaults to false.
- `ReviewCommentsEvents`, a tagged enum of `ChangedComment({ text })` for
  every edit and `RequestedComment({ text })` with the trimmed text when
  the reviewer submits a nonblank comment while not sending.
- `ReviewComments`, a schema-backed component. The comments are shown
  oldest first with an author avatar (the bot icon for an agent, the
  initials for the user, both `aria-hidden`, followed by a visually hidden
  author name), the waiting text as the item title and the comment text
  with preserved line breaks. The form has the shared field group and
  field, the comment label linked to the text area, the ghost `icon-xs`
  info button carrying the Lucide 1.96.0 info icon with the
  `data-icon="inline-start"` marker, the hint tooltip with its arrow, the
  shared text area and the submit Send button. Send is disabled while the
  text is blank after trimming or while sending; the field is disabled
  while sending. A submit while sending or with a blank text is ignored in
  the component. When `sending` turns from true to false the component
  focuses the comment field. The component never clears the text or starts
  a request: the parent stores `ChangedComment`, clears the text on a
  successful save and ends `sending` in both the success and the error
  path. The parent reports the leave draft from the text it stores.
- `ReviewRoundsLabels`: `{ decided, author }`.
- `ReviewRoundsProps`: `{ rounds, labels }`.
- `ReviewRounds(h, props)`, an `h`-first view function returning the item
  group builder. The rounds appear newest first, each with the localized
  title, an agent avatar, the muted sent line and the summary, and, when
  the entry has a decision, a user avatar, the muted decided line, the
  secondary outcome badge and the shared `DecisionNotes` paragraphs from
  `@easter-review-desk/ui-decision-text/decision-text`.
- `ReviewFactsLabels`: `{ issue, session, page, tags, received }`.
- `ReviewFactsFields`: `{ issueKey, issueTitle?, sessionId, page, tags,
  received }`, with the received waiting text already localized.
- `ReviewFactsProps`: the fields plus `labels`.
- `ReviewFacts(h, props)`, an `h`-first view function returning the
  description list: issue with the title joined by ` · ` when the title is
  a nonempty string, session, page, the outline tag badges in a wrapping
  row only when there is at least one tag, and the received time. The
  facts are plain text and badges; there are no links.

## Styles

`@easter-review-desk/ui-review-details/review-details.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared avatar, badge, button, field, item, text area and
tooltip packages; TypeScript sources never import CSS. Selectors stay within
this package's `.review-desk-review-details-*` classes and the active theme
variables. The rules reproduce the original spacing, wrapping, the primary
agent avatar fallback, the 20 px bot icon, the 24 px ghost info button with
its 12 px icon, the visually hidden author names, the rounds rows and the
two-column fact grid. No literal color and no global selector is added.

## Usage

```ts
const SideMessage = UiSchema.TaggedEnum({
  ChangedText: { text: Schema.String },
  RequestedComment: { text: Schema.String }
})

const SideEvents = UiSchema.TaggedEnum({
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String }
})

const CommentsPane = Html.component({
  name: "CommentsPane",
  props: Schema.Struct({ comments: Schema.Array(ReviewCommentEntry) }),
  model: Schema.Struct({ text: Schema.String }),
  message: SideMessage,
  events: SideEvents
}).make({
  init: () => ({ text: "" }),
  update: {
    ChangedText: ($, { text }) =>
      $.evolve({ text }).emit(SideEvents.ChangedComment({ text })),
    RequestedComment: ($, { text }) =>
      $.emit(SideEvents.RequestedComment({ text }))
  },
  view: (h, model) =>
    ReviewComments(h, {
      props: {
        comments: h.props.comments,
        labels: {
          addComment: translate("review.addComment"),
          commentScope: translate("review.commentScope"),
          commentHint: translate("review.commentHint"),
          send: translate("review.send"),
          author: {
            agent: translate("author.agent"),
            user: translate("author.user"),
            initials: translate("author.initials")
          }
        },
        text: model.text,
        sending: sending,
        popup: config.popup
      },
      onEmit: {
        ChangedComment: ({ text }) => SideMessage.ChangedText({ text }),
        RequestedComment: ({ text }) =>
          SideMessage.RequestedComment({ text })
      }
    })
})

ReviewRounds(h, { rounds, labels: { decided, author } })
ReviewFacts(h, { ...factsFields, labels: factsLabels })
```

The parent builds each round title, sent line and decision from the active
language before passing the entries.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component and view
functions inside a parent harness. They cover the sorted comment items with
agent and user avatars, accessible author names and multiline text; the
empty comment list; the form label, field, info button, Lucide icons and
tooltip opening on focus; controlled edits, trimmed submission, ignored
blank and sending submits and parent-side clearing; the sending lock and
focus return when sending ends; changed comments; the rounds order, agent
and user rows, decision badges, notes and conditional decisions; the facts
rows, issue title fallback, tag badges and omitted tag row; the typed event
schemas; and both pure order functions with stable equal timestamps and no
mutation. Run the focused test from this package with
`mise exec -- bun run test`.
