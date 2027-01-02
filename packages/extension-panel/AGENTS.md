# @easter-review-desk/extension-panel

The complete side panel view of the Chrome extension. It keeps the header, the
drawing toggle, the reload and capture warnings, the empty state, the mark
cards, the assignment selects and the submission feedback of the previous
panel while composing the shared `@easter-review-desk/extension-mark-card`,
`@easter-review-desk/extension-submit-feedback` and
`@easter-review-desk/extension-target-select` packages and the shared UI
controls. The package holds no translation copy, no Chrome API, no network
call, no draft store, no connection or sign-in flow and no React: the parent
supplies the active tab, the translated draft, the choices and every label,
and receives each intent as a typed event.

## Public entry

`@easter-review-desk/extension-panel/panel` re-exports the schemas and types
from `src/schema.ts` and renders with the icons of `src/icons.ts`. It exports:

- `Panel`, an `Html.component` with no local state, built on the shared
  `Alert`, `Button`, `Empty`, `Field`, `Kbd`, `ReviewDeskLogo`, `ScrollArea`
  and `Separator` views and on `MarkCard`, `SubmitFeedback` and
  `TargetSelect`.
- `PanelProps`: the schema and type of the props:
  - `tab`: the active tab as an optional `PanelTab` with its `id`, whether
    Chrome `restricted` marks on the page and its optional `url`.
  - `draft`: the optional `PanelDraft` of the active tab: its `marks` (each
    with a `MarkCardItem` and the `MarkCardLabels` formatted for its
    position), selected `sessionId` and `issueKey`, the `picking`,
    `changingMode`, `needsReload`, `sending` and `capturing` flags, the
    optional `drawingError` and the optional submission `status`.
  - `choices`: the `PanelChoices` of the connected Desk, the offered
    `sessions` and `issues` in their caller order.
  - `choicesError`: an optional `SubmitFeedbackChoiceError` holding the
    translated choice failure, or the missing Desk address of the
    `extension-sign-in` contract.
  - `settingsFailed`: whether the parent could not open the settings page.
  - `images`: the three logo addresses `logo`, `inverseLogo` and `mark`, the
    same shape as `LogoImages` of `@easter-review-desk/ui-review-desk-logo`.
  - `labels`: the translated `PanelLabels`: `brand`, `draw`, `restricted`,
    `captureFailed`, `reloadFailed`, `reloadHint`, `reload`, `empty`,
    `enabled`, the two instruction parts, `assignment`, `assignmentHint`,
    `session`, `issue`, and the nested `target` and `submit` labels of the
    shared controls.
- `PanelDrawingError`: the `"CaptureFailed"` and `"ReloadFailed"` codes of the
  drawing warning.
- `PanelInstructions`: the `beforeKey`, `key` and `afterKey` parts of the stop
  drawing hint, where `key` is the text inside the `Kbd` hint.
- `PanelStartInstructions`: the `intro` sentence followed by the same three
  parts around the key shown before drawing starts.
- `PanelTab`, `PanelMark`, `PanelDraft`, `PanelChoices`, `PanelImages`,
  `PanelLabels` and `PanelProps` as value and type exports.
- `PanelEvents`: the typed intents the panel emits:
  - `RequestedTogglePicking` when the drawing button is pressed.
  - `RequestedReload` when the reload button is pressed.
  - `RequestedColorChange` with the mark `id` and the chosen `color`.
  - `RequestedNoteChange` with the mark `id` and the edited `note`.
  - `RequestedRemove` with the mark `id`.
  - `RequestedSessionChange` with the chosen `sessionId`.
  - `RequestedIssueChange` with the chosen `issueKey`.
  - `RequestedSubmit` when the submit button is pressed.
  - `RequestedOpenSettings` when the settings button is pressed.

## Behaviour

- The root is a `main` with class `review-desk-panel`, the original
  `data-slot="live-panel"` and the active tab id as `data-tab-id`. The body
  holds the header, the controls and the scrollable content; the submit
  feedback sits below the body as the footer.
- The header shows `labels.brand` in an `h1` with the shared mark logo, and the
  tab address in a paragraph with its `title` only while the tab exposes a
  `url`.
- The drawing button is the shared `default` button with `aria-pressed` set
  from `picking`, the check icon while picking and the dashed pointer icon
  otherwise. It is disabled without a tab, on a restricted page, while
  `changingMode` and while `sending`. On a restricted page it is described by
  the restricted notice; while `needsReload` is true the notice id is on the
  warning description instead.
- A restricted page shows the translated restricted notice and hides the
  empty state. Without a tab or draft the header keeps its brand and logo and
  the controls stay disabled.
- A warning alert appears while `needsReload` is true or a `drawingError` is
  present. `CaptureFailed` shows `labels.captureFailed`, `ReloadFailed` shows
  `labels.reloadFailed` and a lone reload hint shows `labels.reloadHint`. Only
  `needsReload` adds the outline reload button with the reload icon; pressing
  it emits `RequestedReload`.
- The empty state appears while a draft has no marks and the page is not
  restricted. It shows `labels.enabled` with the stop shortcut while
  picking, otherwise `labels.empty` with the full start instructions. The key text is
  rendered inside the shared `Kbd` hint between `beforeKey` and `afterKey`.
- Every mark of the draft renders one `MarkCard` keyed by its mark id, with its
  position labels and the draft's `sending` flag. Colour, note and remove
  intents pass through as `RequestedColorChange`, `RequestedNoteChange` and
  `RequestedRemove`.
- Below the marks, a separator starts the assignment section with the
  `FieldSet` legend and description and two `TargetSelect` controls: the
  session select with id `session-select` and the issue select with id
  `issue-select`. Both are disabled without a tab or while `sending`; their
  `Selected` intents become `RequestedSessionChange` and
  `RequestedIssueChange`.
- The footer renders `SubmitFeedback` with the draft's mark count and flags,
  the optional submission status, the translated choice error and
  `settingsFailed`. Its submit and settings intents become `RequestedSubmit`
  and `RequestedOpenSettings`.
- The panel never starts a browser or network call, never stores state and
  renders no API key, password or other credential field. The parent owns the
  tab observation, draft actions, connection state, sign-in flow and settings
  page, answers every event by passing new props and translates every failure
  again on a language change.

## Usage

```ts
const instructions = splitStopKey(t("panel.instructions"))
const start = splitStartInstructions(t("panel.start"))
Panel(h, {
  props: {
    ...(tab === undefined ? {} : { tab }),
    ...(draft === undefined ? {} : { draft: translatedDraft }),
    choices,
    ...(choicesError === undefined ? {} : { choicesError }),
    settingsFailed,
    images,
    labels: {
      brand: t("brand", { ns: "common" }),
      draw: t("panel.draw"),
      restricted: t("panel.restricted"),
      captureFailed: t("panel.captureFailed"),
      reloadFailed: t("panel.reloadFailed"),
      reloadHint: t("panel.reloadHint"),
      reload: t("panel.reload"),
      empty: t("panel.empty"),
      enabled: t("panel.enabled"),
      instructions,
      start,
      assignment: t("panel.assignment"),
      assignmentHint: t("panel.assignmentHint"),
      session: t("panel.session"),
      issue: t("panel.issue"),
      target: {
        none: t("panel.none"),
        unavailable: t("panel.unavailableTarget")
      },
      submit: submitLabels
    }
  },
  onEmit: (event) => applyPanelEvent(event)
})
```

The caller splits the two translated rich text strings around their `<key>`
and `<intro>` markup into `PanelInstructions` and `PanelStartInstructions`, and
builds each mark's `MarkCardLabels` with the position formatted into the
heading, colour, remove and image labels. Keep failure data in the parent
draft and translate the choice error, the submission status and every label
again when the language changes.

## Styles

`@easter-review-desk/extension-panel/panel.css` holds the panel layout: the
full-height column, header, title row with the logo, address ellipsis, drawing
controls, restricted and warning text, the pressed and focus-visible drawing
button, the flexible scroll area, content spacing, empty state and assignment
fields. The integrator loads the active theme, the shared UI package
stylesheets, the mark card, target select and submit feedback stylesheets and
this stylesheet after them; no TypeScript file imports CSS. Selectors are
limited to this package's `.review-desk-panel*` classes and their own
attributes. Every color, radius and font comes from the active theme's
variables; there are no literal colors and no global selectors.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlScene`, `HtmlLocator` and `TestHost` on the real component.
They cover the header, logo, address, drawing control and icons; the picking,
restricted, no-tab and no-draft states; the reload hint and capture and reload
errors; the empty state with the key hint; every mark card with its position
labels; typed drawing, reload, mark, target, submit and settings events; the
disabled states while sending and changing the drawing mode; the choice error,
settings failure and submission statuses; live language changes in Hungarian
and English; and the absence of any API key or input field. Run the focused
test from this package with `mise exec -- bun run test`.
