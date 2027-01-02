import type { TFunction } from "@easter-review-desk/translations/translations"
import type { OptionsLabels } from "./settings.ts"

/**
 * Maps the extension translations to the labels of the options page.
 */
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
