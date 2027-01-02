import type { TFunction } from "@easter-review-desk/translations/translations"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"

/**
 * The three image addresses the options page uses for the Review Desk mark.
 * They have the same shape as the shared logo package's `LogoImages`.
 */
export const OptionsImages = Schema.Struct({
  logo: Schema.NonEmptyString,
  inverseLogo: Schema.NonEmptyString,
  mark: Schema.NonEmptyString
})

export type OptionsImages = typeof OptionsImages.Type

/**
 * Every visible text of the options page, already translated by the caller.
 * `example` is the address placeholder, `signedInAs` is the prefix shown
 * before the connected account and `signingIn` also names the busy spinner.
 */
export const OptionsLabels = Schema.Struct({
  heading: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  address: Schema.NonEmptyString,
  example: Schema.NonEmptyString,
  signIn: Schema.NonEmptyString,
  signingIn: Schema.NonEmptyString,
  signOut: Schema.NonEmptyString,
  signedInAs: Schema.NonEmptyString,
  save: Schema.NonEmptyString,
  saving: Schema.NonEmptyString,
  saved: Schema.NonEmptyString
})

export type OptionsLabels = typeof OptionsLabels.Type

export function optionsLabels(t: TFunction<"extension">): OptionsLabels {
  return {
    heading: t("options.heading"),
    description: t("options.connection.description"),
    address: t("options.address"),
    example: t("options.example"),
    signIn: t("options.connection.signIn"),
    signingIn: t("options.connection.signingIn"),
    signOut: t("options.connection.signOut"),
    signedInAs: t("options.connection.account"),
    save: t("options.save"),
    saving: t("options.saving"),
    saved: t("options.saved")
  }
}

/**
 * The translated messages shown for the address field, the address storage
 * and a failed sign-in. Each rejected address carries its attempt number
 * so identical errors still return focus after a batched update.
 */
export const OptionsErrors = Schema.Struct({
  address: Schema.optional(Schema.Struct({ message: Schema.NonEmptyString, attempt: Schema.Int })),
  storage: Schema.optional(Schema.NonEmptyString),
  signIn: Schema.optional(Schema.NonEmptyString)
})

export type OptionsErrors = typeof OptionsErrors.Type

/**
 * The connection state of the extension to the Desk. The parent owns the
 * connection and the sign-in flow; the options page only draws the state.
 */
export const OptionsConnection = UiSchema.TaggedEnum({
  Disconnected: {},
  SigningIn: {},
  Connected: { account: Schema.NonEmptyString }
})

export type OptionsConnection = typeof OptionsConnection.Type

/**
 * Everything the parent controls on the options page: the address, the
 * connection state, the translated texts and errors, the logo images and
 * whether a save is in progress.
 */
export const OptionsProps = Schema.Struct({
  address: Schema.String,
  connection: OptionsConnection,
  labels: OptionsLabels,
  images: OptionsImages,
  saving: Schema.Boolean,
  savedAddress: Schema.NullOr(Schema.String),
  errors: OptionsErrors
})

export type OptionsProps = typeof OptionsProps.Type

/**
 * The intents the options page reports to the parent. The parent decides how
 * to store the address, save it, start or end the sign-in flow and update the
 * props in response.
 */
export const OptionsEvents = UiSchema.TaggedEnum({
  RequestedAddressChange: { address: Schema.String },
  RequestedSave: { address: Schema.String },
  RequestedSignIn: { address: Schema.String },
  RequestedSignOut: {}
})

export type OptionsEvents = typeof OptionsEvents.Type

export const OptionsMessage = UiSchema.TaggedEnum({
  EditedAddress: { address: Schema.String },
  SubmittedForm: {},
  PressedSignIn: {},
  PressedSignOut: {},
  AddressErrorShown: {}
})

export type OptionsMessage = typeof OptionsMessage.Type
