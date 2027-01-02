import en from "@easter-review-desk/translation-catalogues/locales/en/extension.json" with { type: "json" }
import hu from "@easter-review-desk/translation-catalogues/locales/hu/extension.json" with { type: "json" }

export const panelStates = ["restricted", "reload", "sending", "missing"] as const
export type PanelState = typeof panelStates[number]

export const screenText = { en, hu }
export const validAddress = "https://desk.example.com"
export const invalidAddress = "ftp://desk.example.com"
