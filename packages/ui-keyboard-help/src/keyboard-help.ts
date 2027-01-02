import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog, DialogDismissReason } from "effect/ui/kit"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"

/**
 * The localized title and description shown at the top of the help dialog.
 */
export const KeyboardHelpLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString
})
export type KeyboardHelpLabels = typeof KeyboardHelpLabels.Type

/**
 * One keyboard shortcut row: the visible key or keys, the optional accessible
 * name of a symbol key such as the return arrow, and the localized action
 * description.
 */
export const KeyboardHelpShortcut = Schema.Struct({
  keys: Schema.NonEmptyString,
  accessibleKeys: Schema.optional(Schema.NonEmptyString),
  description: Schema.NonEmptyString
})
export type KeyboardHelpShortcut = typeof KeyboardHelpShortcut.Type

export const KeyboardHelpProps = Schema.Struct({
  open: Schema.Boolean,
  labels: KeyboardHelpLabels,
  shortcuts: Schema.Array(KeyboardHelpShortcut)
})
export type KeyboardHelpProps = typeof KeyboardHelpProps.Type

/**
 * The close request of the help dialog with the kit's dismissal reason, and
 * the settled state after the enter or exit transition. The caller owns
 * `open` and closes the dialog when it accepts the request.
 */
export const KeyboardHelpEvents = UiSchema.TaggedEnum({
  RequestedClose: { reason: DialogDismissReason },
  Settled: { open: Schema.Boolean }
})
export type KeyboardHelpEvents = typeof KeyboardHelpEvents.Type

const KeyboardHelpMessage = UiSchema.TaggedEnum({
  RequestedCloseHelp: { reason: DialogDismissReason },
  SettledHelp: { open: Schema.Boolean }
})

const CLASSES = {
  root: "review-desk-keyboard-help",
  portal: "review-desk-keyboard-help-portal",
  overlay: "review-desk-keyboard-help-overlay",
  content: "review-desk-keyboard-help-content",
  header: "review-desk-keyboard-help-header",
  title: "review-desk-keyboard-help-title",
  description: "review-desk-keyboard-help-description",
  list: "review-desk-keyboard-help-list",
  item: "review-desk-keyboard-help-item",
  label: "review-desk-keyboard-help-label",
  screenReaderOnly: "review-desk-keyboard-help-sr-only"
} as const

/**
 * The keyboard shortcuts help dialog of Review Desk. It wraps the kit
 * `Dialog` with the original visible header, description and shortcut list,
 * draws each key with the shared `Kbd`, and reports close requests and the
 * settled state to its parent. The package carries no translations and no
 * key names of its own.
 */
export const KeyboardHelp = Html.component({
  name: "KeyboardHelp",
  props: KeyboardHelpProps,
  model: Schema.Null,
  message: KeyboardHelpMessage,
  events: KeyboardHelpEvents
}).make({
  init: () => null,
  update: {
    RequestedCloseHelp: ($, { reason }) =>
      $.emit(KeyboardHelpEvents.RequestedClose({ reason })),
    SettledHelp: ($, { open }) =>
      $.emit(KeyboardHelpEvents.Settled({ open }))
  },
  view: (h) => {
    const labels = h.props.labels
    return Dialog(h, {
      props: { open: h.props.open },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: ({ reason }) =>
          KeyboardHelpMessage.RequestedCloseHelp({ reason }),
        Settled: ({ open }) => KeyboardHelpMessage.SettledHelp({ open })
      },
      view: (dialog) =>
        h.div
          .class(CLASSES.root)
          .attr("data-slot", "dialog")
          .children(
            dialog
              .portal(
                h.div
                  .class(CLASSES.portal)
                  .attr("data-slot", "dialog-portal")
              )
              ?.children(
                dialog.backdrop(
                  h.div
                    .class(CLASSES.overlay)
                    .attr("data-slot", "dialog-overlay")
                ),
                dialog
                  .popup(h.div)
                  .class(CLASSES.content)
                  .attr("data-slot", "dialog-content")
                  .children(
                    h.div
                      .class(CLASSES.header)
                      .attr("data-slot", "dialog-header")
                      .children(
                        dialog
                          .title(h.h2)
                          .class(CLASSES.title)
                          .attr("data-slot", "dialog-title")
                          .children(labels.title),
                        dialog
                          .description(h.p)
                          .class(CLASSES.description)
                          .attr("data-slot", "dialog-description")
                          .children(labels.description)
                      ),
                    h.ul.class(CLASSES.list).children(
                      h.props.shortcuts.map((shortcut) =>
                        h.li
                          .key(shortcut.keys + " " + shortcut.description)
                          .class(CLASSES.item)
                          .children(
                            h.span
                              .class(CLASSES.label)
                              .children(shortcut.description),
                            Kbd(h).children(
                              shortcut.accessibleKeys === undefined
                                ? shortcut.keys
                                : [
                                    h.span
                                      .attr("aria-hidden", "true")
                                      .children(shortcut.keys),
                                    h.span
                                      .class(CLASSES.screenReaderOnly)
                                      .children(shortcut.accessibleKeys)
                                  ]
                            )
                          )
                      )
                    )
                  )
              )
          )
    })
  }
})
