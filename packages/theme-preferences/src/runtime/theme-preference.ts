import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { themeSelection, type InitialMode } from "./selection.ts"

declare const __REVIEW_DESK_EXTRA_THEMES__: readonly string[]
const extra = typeof __REVIEW_DESK_EXTRA_THEMES__ === "undefined" ? [] : __REVIEW_DESK_EXTRA_THEMES__
const ids = [...themeConfig.themes.map(({ id }) => id), ...extra]

// Vite supplies additional ids only to an isolated test build.
export function runtimeSelection(initialMode: InitialMode, target: "web" | "extension") {
  return themeSelection(resolvePreference, ids, themeConfig.default, initialMode, target === "extension")
}
