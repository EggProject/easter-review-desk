import { storageKey } from "@easter-review-desk/i18n/runtime"
import { prepareSession } from "@easter-review-desk/review-state/lib/session"
import { controlLanguage, mountControls } from "@easter-review-desk/test-fixtures/browser/controls"
import { readPreferences } from "@easter-review-desk/theme-preferences/lib/preferences"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { config } from "../src/config.ts"
import "../src/index.css"
import "@easter-review-desk/ui-button/button.css"
import "@easter-review-desk/ui-dialog/dialog.css"

function cachedLanguage() {
  try {
    return localStorage.getItem(storageKey)
  } catch {
    return null
  }
}

const signIn = location.pathname === "/login" || location.pathname === "/consent"
const [status, preferences] = signIn
  ? ["sign-in", undefined] as const
  : await Promise.all([prepareSession(), readPreferences()])
if (status === "error") throw new Error("Could not prepare the test session")

const theme = createThemePreference(config.theme, "web")
theme.apply(preferences)
window.addEventListener("pagehide", () => { theme.dispose() }, { once: true })
await mountControls(controlLanguage(preferences?.language, cachedLanguage()))
requestAnimationFrame(() => {
  requestAnimationFrame(() => document.getElementById("splash")?.dispatchEvent(new Event("app-ready")))
})
