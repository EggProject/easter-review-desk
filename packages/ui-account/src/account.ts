import { Redacted, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Input } from "@easter-review-desk/ui-input/input"

const ROUND_STROKE = "round"
const SECONDARY_VARIANT = "secondary"
const GHOST_VARIANT = "ghost"

const KEY_NAME = "name"
const CREATED_KEY_ID = "created-key"

const CLASSES = {
  root: "review-desk-account",
  overlay: "review-desk-account-overlay",
  viewport: "review-desk-account-viewport",
  content: "review-desk-account-content",
  header: "review-desk-account-header",
  title: "review-desk-account-title",
  description: "review-desk-account-description",
  error: "review-desk-account-error",
  key: "review-desk-account-key",
  keyName: "review-desk-account-key-name",
  footer: "review-desk-account-footer",
  signOut: "review-desk-account-sign-out",
  close: "review-desk-account-close",
  closeIcon: "review-desk-account-close-icon",
  srOnly: "review-desk-account-sr-only"
} as const

/**
 * One extension key shown in the account dialog. The name may be absent or
 * null when the server did not store one.
 */
export const AccountKey = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String))
})
export type AccountKey = typeof AccountKey.Type

/**
 * The localized texts the caller supplies to the account dialog. The package
 * carries no translations.
 */
export const AccountLabels = Schema.Struct({
  open: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  revokeHint: Schema.NonEmptyString,
  keyName: Schema.NonEmptyString,
  create: Schema.NonEmptyString,
  created: Schema.NonEmptyString,
  copyHint: Schema.NonEmptyString,
  failed: Schema.NonEmptyString,
  revoke: Schema.NonEmptyString,
  signOut: Schema.NonEmptyString,
  close: Schema.NonEmptyString
})
export type AccountLabels = typeof AccountLabels.Type

/**
 * The data and state of the account dialog. The parent owns the key list,
 * the newly created secret, the pending flag and whether the failure message
 * shows; every text is already translated. `created` carries the secret in a
 * `Redacted` so it stays hidden from history and diagnostics.
 */
export const AccountProps = Schema.Struct({
  labels: AccountLabels,
  keys: Schema.Array(AccountKey),
  created: Schema.optional(Schema.Redacted(Schema.String)),
  failed: Schema.optional(Schema.Boolean),
  pending: Schema.optional(Schema.Boolean)
})
export type AccountProps = typeof AccountProps.Type

const createdValue = (created: AccountProps["created"]): string | undefined =>
  created === undefined ? undefined : Redacted.value(created)

/**
 * What the account dialog reports to its parent. `ChangedOpen` follows the
 * dialog and tells the parent to clear `created` and `keys` and, on opening,
 * load the key list. `RequestedKeyCreation` carries the trimmed nonblank key
 * name, `RequestedKeyRevocation` carries the key id and `RequestedSignOut`
 * asks to sign out. The dialog performs no request and reads or writes no
 * stored value itself.
 */
export const AccountEvents = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  RequestedKeyCreation: { name: Schema.String },
  RequestedKeyRevocation: { keyId: Schema.String },
  RequestedSignOut: {}
})
export type AccountEvents = typeof AccountEvents.Type

const AccountMessage = UiSchema.TaggedEnum({
  OpenedDialog: {},
  ClosedDialog: {},
  ChangedName: { value: Schema.String },
  SubmittedName: { name: Schema.String },
  PressedRevoke: { keyId: Schema.String },
  PressedSignOut: {},
  ResetName: {}
})

const AccountModel = Schema.Struct({
  open: Schema.Boolean,
  name: Schema.String
})

const CloseIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(CLASSES.closeIcon)
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": ROUND_STROKE,
      "stroke-linejoin": ROUND_STROKE,
      "aria-hidden": "true"
    })
    .children(
      h.path.attr("d", "M18 6 6 18"),
      h.path.attr("d", "m6 6 12 12")
    )

/**
 * The account dialog shared by the review clients: its trigger, the API key
 * list, key creation and the sign-out action. It is built from the shared
 * button, field and input controls and the headless dialog of `effect/ui/kit`,
 * keeps the original slots and appearance, and reports every operation as a
 * typed event. It starts no network request and stores no credentials.
 */
export const Account = Html.component({
  name: "Account",
  props: AccountProps,
  model: AccountModel,
  message: AccountMessage,
  events: AccountEvents,
  restore: false
}).make({
  init: () => ({ open: false, name: "" }),
  onPropsChange: (props, previous) => {
    const created = createdValue(props.created)
    return created !== createdValue(previous.created) &&
      created !== undefined &&
      created !== ""
      ? AccountMessage.ResetName()
      : undefined
  },
  update: {
    OpenedDialog: ($) =>
      $.evolve({ open: true, name: "" }).emit(
        AccountEvents.ChangedOpen({ open: true })
      ),
    ClosedDialog: ($) =>
      $.evolve({ open: false, name: "" }).emit(
        AccountEvents.ChangedOpen({ open: false })
      ),
    ChangedName: ($, { value }) => $.evolve({ name: value }),
    SubmittedName: ($, { name }) =>
      $.props.pending === true
        ? $.model
        : $.emit(AccountEvents.RequestedKeyCreation({ name })),
    PressedRevoke: ($, { keyId }) =>
      $.emit(AccountEvents.RequestedKeyRevocation({ keyId })),
    PressedSignOut: ($) => $.emit(AccountEvents.RequestedSignOut()),
    ResetName: ($) => ($.model.name === "" ? $.model : $.evolve({ name: "" }))
  },
  view: (h, model) => {
    const labels = h.props.labels
    const pending = h.props.pending === true
    const created = createdValue(h.props.created)
    const createdText =
      created === undefined || created === "" ? undefined : created
    const createdKeyId = h.id(CREATED_KEY_ID)

    return Dialog(h, {
      props: { open: model.open },
      onEmit: {
        RequestedOpen: () => AccountMessage.OpenedDialog(),
        RequestedClose: () => AccountMessage.ClosedDialog(),
        Settled: () => undefined
      },
      view: (dialog) =>
        h.div.class(CLASSES.root).children(
          Button(h, {
            element: dialog.trigger(h.button),
            variant: "outline"
          })
            .attr("data-slot", "dialog-trigger")
            .children(labels.open),
          dialog
            .portal(h.div.attr("data-slot", "dialog-portal"))
            ?.children(
              dialog.backdrop(
                h.div
                  .class(CLASSES.overlay)
                  .attr("data-slot", "dialog-overlay")
              ),
              dialog
                .viewport(h.div.class(CLASSES.viewport))
                .children(
                  dialog
                    .popup(
                      h.div
                        .class(CLASSES.content)
                        .attr("data-slot", "dialog-content")
                    )
                    .children(
                      h.div
                        .class(CLASSES.header)
                        .attr("data-slot", "dialog-header")
                        .children(
                          dialog
                            .title(
                              h.h2
                                .class(CLASSES.title)
                                .attr("data-slot", "dialog-title")
                            )
                            .children(labels.title),
                          dialog
                            .description(
                              h.p
                                .class(CLASSES.description)
                                .attr("data-slot", "dialog-description")
                            )
                            .children(labels.revokeHint)
                        ),
                      h.form
                        .on("submit", ({ fields }) => {
                          const name = (fields[KEY_NAME] ?? "").trim()
                          return name === ""
                            ? undefined
                            : AccountMessage.SubmittedName({ name })
                        })
                        .children(
                          FieldGroup(h).children(
                            Field(h).children(
                              FieldLabel(h, { htmlFor: KEY_NAME }).children(
                                labels.keyName
                              ),
                              Input(h, {
                                props: { value: model.name },
                                onUpdate: ({ value }) =>
                                  AccountMessage.ChangedName({ value })
                              }).attrs({
                                id: KEY_NAME,
                                name: KEY_NAME,
                                required: ""
                              })
                            ),
                            Button(h, {
                              props: { type: "submit", disabled: pending }
                            })
                              .attr("data-slot", "button")
                              .children(labels.create),
                            createdText === undefined
                              ? undefined
                              : Field(h).children(
                                  FieldLabel(h, {
                                    htmlFor: createdKeyId
                                  }).children(labels.created),
                                  Input(h, {
                                    props: { value: createdText }
                                  }).attrs({
                                    id: createdKeyId,
                                    readonly: ""
                                  }),
                                  FieldDescription(h).children(labels.copyHint)
                                )
                          )
                        ),
                      h.props.failed === true
                        ? h.p
                            .class(CLASSES.error)
                            .attr("role", "alert")
                            .children(labels.failed)
                        : undefined,
                      h.props.keys.map((key) =>
                        h.div
                          .key(key.id)
                          .class(CLASSES.key)
                          .children(
                            h.span
                              .class(CLASSES.keyName)
                              .children(key.name ?? ""),
                            Button(h, {
                              variant: "outline",
                              props: { type: "button", disabled: pending },
                              onPress: AccountMessage.PressedRevoke({
                                keyId: key.id
                              })
                            })
                              .attr("data-slot", "button")
                              .children(labels.revoke)
                          )
                      ),
                      h.div
                        .class(CLASSES.footer)
                        .attr("data-slot", "dialog-footer")
                        .children(
                          Button(h, {
                            props: { type: "button", disabled: pending },
                            onPress: AccountMessage.PressedSignOut()
                          })
                            .class(CLASSES.signOut)
                            .attr("data-variant", SECONDARY_VARIANT)
                            .attr("data-slot", "button")
                            .children(labels.signOut)
                        ),
                      Button(h, { element: dialog.close(h.button) })
                        .class(CLASSES.close)
                        .attr("data-variant", GHOST_VARIANT)
                        .attr("data-slot", "dialog-close")
                        .children(
                          CloseIcon(h),
                          h.span
                            .class(CLASSES.srOnly)
                            .children(labels.close)
                        )
                    )
                )
            )
        )
    })
  }
})
