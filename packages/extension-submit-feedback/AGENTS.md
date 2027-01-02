# @easter-review-desk/extension-submit-feedback

The submit feedback of the Chrome extension side panel. It keeps the alerts,
receipt link, settings action, submit button, spinner, icons and disable
reasons of the previous panel footer while using the shared
`@easter-review-desk/ui-alert`, `@easter-review-desk/ui-button` and
`@easter-review-desk/ui-spinner` packages. The package holds no translation
copy, no Chrome API, no submission code and no React: the parent supplies the
translated texts and error messages, and receives submit and settings presses
as typed events.

## Public entry

`@easter-review-desk/extension-submit-feedback/submit-feedback` re-exports
the schemas and types from `src/schema.ts` and renders with the icons of
`src/icons.ts`. It exports:

- `SubmitFeedback`, an `Html.component` with no local state.
- `SubmitFeedbackLabels`: the translated `send`, `sending`, `pending`,
  `capturing`, `addMark`, `addServer`, `sent`, `open`, `settings` and
  `settingsFailed` texts. `sending` also names the busy spinner.
- `SubmitFeedbackChoiceError`: the translated choice error as a tagged union:
  `MissingDeskAddress` with its `message`, or `Failure` with any other desk
  failure's translated `message`.
- `SubmitFeedbackStatus`: the last submission outcome, either `Success` with
  its `submissionsUrl` or `Error` with its translated `message`.
- `SubmitFeedbackDraft`: the part of the active tab draft the feedback reads:
  `markCount`, `sending`, `capturing` and an optional `status`.
- `SubmitFeedbackProps`: the schema and type of the props: the optional
  `draft`, the optional `choicesError`, `settingsFailed` and `labels`.
- `SubmitFeedbackEvents`: the typed events sent to the parent: `RequestedSubmit`
  and `RequestedOpenSettings`. The parent calls the draft's submit action and
  opens the options page in answer, and passes `settingsFailed: true` when
  opening the options page fails.

The parent maps a `PanelSnapshot` to the props with
`markCount: draft.marks.length`, `sending: draft.sending`,
`capturing: draft.pendingMark !== undefined` and `status` translated from the
snapshot status. An absent draft stays absent. A `MissingDeskAddress` failure
also carries its translated message in `choicesError`.

## Behaviour

- The disable reason follows the original priority: `sending` shows
  `labels.pending`, a pending mark capture shows `labels.capturing`, no marks
  or no draft shows `labels.addMark`, and a missing desk address with marks
  shows `labels.addServer`. Otherwise the submit button is enabled.
- The reason paragraph has id `submit-reason` and class
  `review-desk-submit-feedback-reason`; the submit button refers to it through
  `aria-describedby` only while disabled.
- The alerts area appears only while a choice error or a draft status exists.
  The choices error is a `danger` alert with `data-choices-status="error"`.
  The submission error is a `destructive` alert with
  `data-submit-status="error"`. The success alert has role `status`,
  `data-submit-status="success"`, the `labels.sent` title and the
  `labels.open` link with `submissionsUrl`, `target="_blank"` and
  `rel="noopener noreferrer"`.
- Only a `MissingDeskAddress` choice error adds the settings block with its
  `labels.settings` button (`data-slot="button"`). When `settingsFailed` is
  true it shows `labels.settingsFailed` in a nested alert description. Pressing
  the button emits `RequestedOpenSettings`.
- While sending, the submit button shows the shared spinner with the
  `labels.sending` name, `aria-hidden="true"` and the `labels.sending` text;
  otherwise it shows the original send icon and `labels.send` text. The submit
  button keeps `data-slot="submit"`, its `type="button"` and its report icon.
- The interface renders no API key, password or other credential field and no
  input element.
- The submit button uses the shared `default` variant with marks and the
  shared `outline` variant without marks, styled with the original secondary
  theme tokens by this package's stylesheet.

## Usage

```ts
const translatedDraft = draft === undefined
  ? {}
  : {
      draft: {
        markCount: draft.marks.length,
        sending: draft.sending,
        capturing: draft.pendingMark !== undefined,
        ...(draft.status === undefined
          ? {}
          : {
              status: draft.status.kind === "success"
                ? SubmitFeedbackStatus.Success({
                    submissionsUrl: draft.status.submissionsUrl
                  })
                : SubmitFeedbackStatus.Error({
                    message: translateFailure(draft.status.failure)
                  })
            })
      }
    }
const translatedChoicesError = choicesFailure === undefined
  ? {}
  : {
      choicesError: choicesFailure._tag === "MissingDeskAddress"
        ? SubmitFeedbackChoiceError.MissingDeskAddress({
            message: translateFailure(choicesFailure)
          })
        : SubmitFeedbackChoiceError.Failure({
            message: translateFailure(choicesFailure)
          })
    }
SubmitFeedback(h, {
  props: {
    ...translatedDraft,
    ...translatedChoicesError,
    settingsFailed,
    labels: {
      send: t("submit.send"),
      sending: t("submit.sending"),
      pending: t("submit.pending"),
      capturing: t("submit.capturing"),
      addMark: t("submit.addMark"),
      addServer: t("submit.addServer"),
      sent: t("submit.sent"),
      open: t("submit.open"),
      settings: t("submit.settings"),
      settingsFailed: t("submit.settingsFailed")
    }
  },
  onEmit: {
    RequestedSubmit: () => Message.PressedSubmit(),
    RequestedOpenSettings: () => Message.PressedOpenSettings()
  }
})
```

Keep failure data in the parent draft and translate it again when the language
changes, so the visible messages follow a live language switch.

## Styles

`@easter-review-desk/extension-submit-feedback/submit-feedback.css` holds the
footer layout, the scrollable alerts container, the smaller settings button
and its icon, the full-width large submit button, its secondary appearance
without marks, the reason paragraph and the reduced-motion spinner. The
integrator loads the shared alert, button and spinner stylesheets after the
active theme and this stylesheet after them; no TypeScript file imports CSS.
Selectors are limited to this package's own
`review-desk-submit-feedback*` classes and their attributes. Every color,
radius and font comes from the active theme's variables; there are no literal
colors and no global selectors.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlScene`, `HtmlLocator` and `TestHost` on the real component.
They cover the disabled submit state and original send icon, the disable
reason priority, the choice, submission and success alerts with their icons
and receipt link, the missing address settings action and its failure text,
the busy spinner, the typed submit and settings events, live language
updates, and the absence of any API key or input field. Run the focused test
from this package with `mise exec -- bun run test`.
