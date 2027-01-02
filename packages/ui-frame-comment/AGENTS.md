# @easter-review-desk/ui-frame-comment

The shared comment control of one frame of a batch review, used by the web
application and the Chrome extension. While the review waits for the user it
shows the shared field, title, description and text area for editing the
comment; otherwise it shows the saved comment as a labelled section, or
nothing when no comment is saved. The caller owns the comment text and
handles every change, save and cancel event. The package carries no
translation, configuration, storage or network access.

## Public entry

`@easter-review-desk/ui-frame-comment/frame-comment` exports:

- `FrameCommentLabels`, its schema and type: the localized `title`, `hint`,
  `save` and `cancel` texts.
- `FrameCommentProps`, its schema and type:
  - `saved`: the saved comment of the frame.
  - `text`: the controlled draft text owned by the parent.
  - `waiting`: whether the review waits for the user. False shows the saved
    comment or nothing; true shows the comment form.
  - `disabled`: optional flag, false by default. True locks the field, the
    text area and Save, and disables the visible Cancel button while a save
    is in flight.
  - `labels`: `FrameCommentLabels`.
  - `cancelKey`: the caller's configured cancel key, for example
    `config.keys.cancel`. The package holds no key setting of its own.
- `FrameCommentEvents`, its schema and type:
  - `ChangedText({ text })` on every edit of the text area.
  - `RequestedSave()` when the form is submitted while enabled, dirty and
    non-empty after trimming.
  - `RequestedCancel()` when the visible Cancel button is pressed, or when
    the configured cancel key is pressed in the dirty text area outside
    composition.
- `FrameComment`, the schema-backed Effect UI component. It keeps the
  original shared field group, field, label, text area, description and
  button row, with the original `data-slot` values from the shared controls.

The saved text is compared with the trimmed draft. While the parent discards
a whitespace-only edit as equal to the saved text, the model remembers the
typed text together with the saved value it belongs to, so the text area
keeps showing the hidden whitespace until the draft text or the saved text
changes. Save is disabled and shows no Cancel button while the trimmed draft
equals the saved text or is empty. The outline Save button is a submit
button; the ghost Cancel button appears only while the draft is dirty. A
disabled Cancel button stays visible while dirty. Escape or the configured
cancel key cancels only a dirty draft, outside composition, and prevents the
default when it acts. The component performs no storage or network
operation.

## Styles

`@easter-review-desk/ui-frame-comment/frame-comment.css` holds the styles.
The integrator loads it after the active theme and the shared field,
textarea and button sheets; TypeScript sources never import CSS. Selectors
are limited to this package's `.review-desk-frame-comment*` classes. They
reproduce the original column gap, the saved section's message wrapping and
pre-wrapped whitespace, the heading reset, the wrapped action row, and the
ghost Cancel hover state in light and dark modes using the active theme's
variables. No literal colour or global selector is added.

## Usage

```ts
FrameComment(h, {
  props: {
    saved: frame.note ?? "",
    text: model.text,
    waiting: review.status === "waiting-user",
    disabled: model.pending,
    labels: {
      title: translate("editors.batch.comment"),
      hint: translate("editors.batch.commentHint"),
      save: translate("editors.batch.saveComment"),
      cancel: translate("editors.cancel")
    },
    cancelKey: config.keys.cancel
  },
  onEmit: {
    ChangedText: ({ text }) => Message.ChangedComment({ text }),
    RequestedSave: () => Message.RequestedSaveComment(),
    RequestedCancel: () => Message.RequestedCancelComment()
  }
})
```

The parent stores the text, treats a draft whose trimmed value equals the
saved comment as no draft, performs the save and moves focus on cancel, just
as the original batch detail does.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component and a parent
harness. They cover the saved section and empty state when not waiting, the
waiting form structure and label wiring, typing, save, submit and cancel
events, dismissed whitespace-only edits, disabled fields with visible
disabled Cancel, label changes, the configured cancel key with composition
and other keys, and clearing a stale whitespace edit when the saved comment
changes. Run the focused test from this package with
`mise exec -- bun run test`.
