import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { optionsLabels } from "@easter-review-desk/extension-options/options"
import { createTranslations } from "@easter-review-desk/i18n/runtime"

export async function connectionLabels(language: Language) {
  const t = (await createTranslations(language)).getFixedT(language, "extension")
  return {
    labels: optionsLabels(t),
    required: t("error.addressRequired"),
    invalid: t("error.invalidDeskAddress"),
  }
}

function instructions(value: string) {
  const match = /^([^<]*)<key>([^<]+)<\/key>([^<]*)$/u.exec(value)
  if (!match?.[2]) throw new Error("Missing drawing shortcut")
  return { beforeKey: match[1] ?? "", key: match[2], afterKey: match[3] ?? "" }
}

export async function panelLabels(language: Language) {
  const translations = await createTranslations(language)
  const t = translations.getFixedT(language, "extension")
  const heading = /^<intro>([^<]+)<\/intro>(.+)$/u.exec(t("panel.start"))
  if (!heading?.[1] || !heading[2]) throw new Error("Missing drawing introduction")
  const position = 1
  return {
    missingDeskAddress: t("error.missingDeskAddress"),
    labels: {
      brand: translations.getFixedT(language, "common")("brand"),
      draw: t("panel.draw"), restricted: t("panel.restricted"),
      captureFailed: t("panel.captureFailed"), reloadFailed: t("panel.reloadFailed"),
      reloadHint: t("panel.reloadHint"), reload: t("panel.reload"),
      empty: t("panel.empty"), enabled: t("panel.enabled"),
      instructions: instructions(t("panel.instructions")),
      start: { intro: heading[1], ...instructions(heading[2]) },
      assignment: t("panel.assignment"), assignmentHint: t("panel.assignmentHint"),
      session: t("panel.session"), issue: t("panel.issue"),
      target: { none: t("panel.none"), unavailable: t("panel.unavailableTarget") },
      submit: {
        send: t("submit.send"), sending: t("submit.sending"), pending: t("submit.pending"),
        capturing: t("submit.capturing"), addMark: t("submit.addMark"), addServer: t("submit.addServer"),
        sent: t("submit.sent"), open: t("submit.open"), settings: t("submit.settings"),
        settingsFailed: t("submit.settingsFailed"),
      },
    },
    mark: {
      heading: t("mark.heading", { position }), color: t("mark.color", { position }),
      remove: t("mark.remove", { position }), image: t("mark.image", { position }),
      note: t("mark.note"), red: t("mark.red"), blue: t("mark.blue"),
      green: t("mark.green"), yellow: t("mark.yellow"), purple: t("mark.purple"),
    },
  }
}
