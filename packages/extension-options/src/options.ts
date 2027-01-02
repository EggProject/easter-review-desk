import { Alert, AlertStatusIcon, AlertDescription } from "@easter-review-desk/ui-alert/alert"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@easter-review-desk/ui-card/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Input } from "@easter-review-desk/ui-input/input"
import { ReviewDeskLogo } from "@easter-review-desk/ui-review-desk-logo/review-desk-logo"
import { Spinner } from "@easter-review-desk/ui-spinner/spinner"
import { Command as EffectCommand } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { saveIcon } from "./icons.ts"
import {
  OptionsConnection,
  OptionsErrors,
  OptionsEvents,
  OptionsImages,
  OptionsLabels,
  OptionsMessage,
  OptionsModel,
  OptionsProps
} from "./settings.ts"

export { optionsLabels } from "./labels.ts"

export {
  OptionsConnection,
  OptionsErrors,
  OptionsEvents,
  OptionsImages,
  OptionsLabels,
  OptionsProps
}

const CLASSES = {
  connection: "review-desk-options-connection",
  account: "review-desk-options-account",
  accountText: "review-desk-options-account-text",
  accountLabel: "review-desk-options-account-label",
  accountName: "review-desk-options-account-name",
  signOut: "review-desk-options-sign-out",
  signIn: "review-desk-options-sign-in",
  root: "review-desk-options",
  title: "review-desk-options-title",
  logo: "review-desk-options-logo",
  addressLabel: "review-desk-options-address-label",
  addressInput: "review-desk-options-address-input",
  footer: "review-desk-options-footer",
  feedback: "review-desk-options-feedback",
  feedbackIcon: "review-desk-options-feedback-icon",
  save: "review-desk-options-save"
} as const

const CONNECTION_SLOT = "options-connection"
const ACCOUNT_SLOT = "options-account"
const SPELLCHECK_DISABLED = "false"
const ADDRESS_REFERENCE = "OptionsAddressInput"
const SIGN_IN_BUTTON_REFERENCE = "OptionsSignInButton"
const SIGNING_IN_BUTTON_REFERENCE = "OptionsSigningInButton"
const SIGN_OUT_BUTTON_REFERENCE = "OptionsSignOutButton"
const ADDRESS_ID = "desk-server-url"
const ADDRESS_ERROR_ID = "desk-address-error"
const LOGO_VARIANT = "mark"
const ADDRESS_TYPE = "url"
const AUTOCOMPLETE = "off"

const OptionsAddressInput = Html.ref(ADDRESS_REFERENCE, "input")
const OptionsSignInButton = Html.ref(SIGN_IN_BUTTON_REFERENCE, "button")
const OptionsSigningInButton = Html.ref(
  SIGNING_IN_BUTTON_REFERENCE,
  "button"
)
const OptionsSignOutButton = Html.ref(SIGN_OUT_BUTTON_REFERENCE, "button")

const focusAddressInput = () =>
  HtmlCommand.Focus.make({ ref: OptionsAddressInput }).pipe(
    EffectCommand.asNoop
  )

const connectionFocusTarget = (connection: OptionsConnection["_tag"]) =>
  connection === "Connected"
    ? OptionsSignOutButton
    : connection === "SigningIn"
    ? OptionsSigningInButton
    : OptionsSignInButton

const focusConnectionButton = (connection: OptionsConnection["_tag"]) =>
  HtmlCommand.Focus.make({ ref: connectionFocusTarget(connection) }).pipe(
    EffectCommand.asNoop
  )

const alert = <Message>(h: Html.Tags<Message>, message: string) =>
  Alert(h, "destructive").children(
    AlertStatusIcon(h, "error"),
    AlertDescription(h).children(message)
  )

const connectionSection = (
  h: Html.Tags<OptionsMessage>,
  props: OptionsProps
) => {
  const { connection, errors, labels } = props
  if (connection._tag === "Connected") {
    return h.div
      .class(CLASSES.connection)
      .attr("data-slot", CONNECTION_SLOT)
      .children(
        h.div
          .class(CLASSES.account)
          .attr("data-slot", ACCOUNT_SLOT)
          .children(
            h.p.class(CLASSES.accountText).children(
              h.span
                .class(CLASSES.accountLabel)
                .children(labels.signedInAs),
              " ",
              h.span
                .class(CLASSES.accountName)
                .children(connection.account)
            ),
            Button(h, {
              variant: "outline",
              onPress: OptionsMessage.PressedSignOut()
            })
              .ref(OptionsSignOutButton)
              .on(
                "focus",
                OptionsMessage.FocusedConnectionButton({
                  connection: "Connected"
                })
              )
              .on(
                "blur",
                OptionsMessage.BlurredConnectionButton({
                  connection: "Connected"
                })
              )
              .attr("data-slot", "button")
              .class(CLASSES.signOut)
              .children(labels.signOut)
          )
      )
  }
  const signingIn = connection._tag === "SigningIn"
  return h.div
    .class(CLASSES.connection)
    .attr("data-slot", CONNECTION_SLOT)
    .children(
      !signingIn && errors.signIn !== undefined
        ? alert(h, errors.signIn)
        : undefined,
      signingIn
        ? Button(h, {
            props: { disabled: true, focusableWhenDisabled: true },
            variant: "default"
          })
            .ref(OptionsSigningInButton)
            .on(
              "focus",
              OptionsMessage.FocusedConnectionButton({
                connection: "SigningIn"
              })
            )
            .on(
              "blur",
              OptionsMessage.BlurredConnectionButton({
                connection: "SigningIn"
              })
            )
            .attr("data-slot", "button")
            .class(CLASSES.signIn)
            .children(
              Spinner(h, labels.signingIn)
                .attr("aria-hidden", "true")
                .attr("data-icon", "inline-start"),
              labels.signingIn
            )
        : Button(h, {
            variant: "default",
            onPress: OptionsMessage.PressedSignIn()
          })
            .ref(OptionsSignInButton)
            .on(
              "focus",
              OptionsMessage.FocusedConnectionButton({
                connection: "Disconnected"
              })
            )
            .on(
              "blur",
              OptionsMessage.BlurredConnectionButton({
                connection: "Disconnected"
              })
            )
            .attr("data-slot", "button")
            .class(CLASSES.signIn)
            .children(labels.signIn)
    )
}

/**
 * The connection settings page of the Chrome extension. It keeps the address
 * field, the card, the save feedback, the address error focus and the
 * connection control focus of the previous page, and places the Desk sign-in
 * or the connected account where the API key field stood. Every text, the
 * address, the connection state and the errors come from the parent; edits,
 * saving, sign-in and sign-out leave the page as typed events, and the parent
 * answers them with new props.
 */
export const Options = Html.component({
  name: "Options",
  props: OptionsProps,
  model: OptionsModel,
  message: OptionsMessage,
  events: OptionsEvents
}).make({
  init: () => ({ focusedConnection: null }),
  onPropsChange: (props, previous) => {
    const addressErrorAppeared =
      !props.saving && props.errors.address !== undefined &&
      (previous.saving ||
        props.errors.address.attempt !== previous.errors.address?.attempt)
    if (addressErrorAppeared) return OptionsMessage.AddressErrorShown()
    if (props.connection._tag !== previous.connection._tag) {
      return OptionsMessage.ConnectionChanged({
        previous: previous.connection._tag
      })
    }
    return undefined
  },
  update: {
    EditedAddress: ($, { address }) =>
      $.props.saving
        ? $.model
        : $.emit(
            OptionsEvents.RequestedAddressChange({ address })
          ),
    SubmittedForm: ($) =>
      $.props.saving
        ? $.model
        : $.emit(OptionsEvents.RequestedSave({ address: $.props.address })),
    PressedSignIn: ($) =>
      $.props.connection._tag === "Disconnected"
        ? $.emit(OptionsEvents.RequestedSignIn({ address: $.props.address }))
        : $.model,
    PressedSignOut: ($) =>
      $.props.connection._tag === "Connected"
        ? $.emit(OptionsEvents.RequestedSignOut())
        : $.model,
    AddressErrorShown: ($) =>
      $.set({ focusedConnection: null }).run(focusAddressInput()),
    FocusedConnectionButton: ($, { connection }) =>
      $.model.focusedConnection === connection
        ? $.model
        : $.evolve({ focusedConnection: connection }),
    BlurredConnectionButton: ($, { connection }) =>
      $.model.focusedConnection === connection
        ? $.evolve({ focusedConnection: null })
        : $.model,
    ConnectionChanged: ($, { previous }) => {
      const connection = $.props.connection._tag
      if ($.model.focusedConnection !== previous) return $.model
      return $.set({ focusedConnection: connection }).run(
        focusConnectionButton(connection)
      )
    }
  },
  view: (h) => {
    const { address, errors, images, labels, saving } = h.props
    const addressInvalid = errors.address !== undefined
    const showSaved = !saving && h.props.savedAddress === address &&
      !addressInvalid && errors.storage === undefined
    return h.form
      .class(CLASSES.root)
      .attr("novalidate", "")
      .on("submit", OptionsMessage.SubmittedForm())
      .children(
        Card(h).children(
          CardHeader(h).children(
            CardTitle(h)
              .class(CLASSES.title)
              .children(
                h.h1.children(labels.heading),
                ReviewDeskLogo(h, { images, variant: LOGO_VARIANT }).class(
                  CLASSES.logo
                )
              ),
            CardDescription(h).children(labels.description)
          ),
          CardContent(h).children(
            FieldGroup(h).children(
              Field(h, { invalid: addressInvalid }).children(
                FieldLabel(h, { htmlFor: ADDRESS_ID })
                  .class(CLASSES.addressLabel)
                  .children(labels.address),
                Input(h, {
                  props: { value: address },
                  onUpdate: ({ value }) =>
                    OptionsMessage.EditedAddress({ address: value })
                })
                  .ref(OptionsAddressInput)
                  .class(CLASSES.addressInput)
                  .attr("id", ADDRESS_ID)
                  .attr("name", ADDRESS_ID)
                  .attr("type", ADDRESS_TYPE)
                  .attr("required", "")
                  .attr("readonly", saving ? "" : undefined)
                  .attr("spellcheck", SPELLCHECK_DISABLED)
                  .attr("autocomplete", AUTOCOMPLETE)
                  .attr("aria-invalid", addressInvalid ? "true" : "false")
                  .attr(
                    "aria-describedby",
                    addressInvalid ? ADDRESS_ERROR_ID : undefined
                  )
                  .attr("placeholder", labels.example),
                FieldError(h, {
                  errors: [{ message: errors.address?.message }]
                })?.attr("id", ADDRESS_ERROR_ID)
              ),
              connectionSection(h, h.props),
              errors.storage === undefined
                ? undefined
                : alert(h, errors.storage)
            )
          ),
          CardFooter(h)
            .class(CLASSES.footer)
            .children(
              h.output
                .class(CLASSES.feedback)
                .children(
                  showSaved
                    ? [
                        AlertStatusIcon(h, "success").class(
                          CLASSES.feedbackIcon
                        ),
                        labels.saved
                      ]
                    : undefined
                ),
              Button(h, {
                props: { type: "submit", disabled: saving },
                variant: "default"
              })
                .attr("data-slot", "button")
                .class(CLASSES.save)
                .children(
                  saving
                    ? [
                        Spinner(h, labels.saving)
                          .attr("aria-hidden", "true")
                          .attr("data-icon", "inline-start"),
                        labels.saving
                      ]
                    : [saveIcon(h), labels.save]
                )
            )
        )
      )
  }
})
