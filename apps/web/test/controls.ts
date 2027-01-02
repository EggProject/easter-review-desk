import { storageKey } from "@easter-review-desk/i18n/runtime"
import { prepareSession } from "@easter-review-desk/review-state/lib/session"
import { controlLanguage, mountControls } from "@easter-review-desk/test-fixtures/browser/controls"
import { readPreferences } from "@easter-review-desk/theme-preferences/lib/preferences"
import inverseLogo from "@easter-review-desk/theme-boot/assets/logo-inverse.svg"
import logo from "@easter-review-desk/theme-boot/assets/logo.svg"
import mark from "@easter-review-desk/theme-boot/assets/mark.svg"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { config } from "../src/config.ts"
import "../src/index.css"
import "@easter-review-desk/ui-button/button.css"
import "@easter-review-desk/ui-dialog/dialog.css"
import "@easter-review-desk/test-fixtures/browser/controls.css"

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
const language = controlLanguage(preferences?.language, cachedLanguage())
const examples = new URLSearchParams(location.search).get("controls")
if (
  examples === "desk-shell-reference" ||
  examples === "desk-inbox-reference" ||
  examples === "desk-decisions-reference" ||
  examples === "desk-submissions-reference" ||
  examples === "desk-account-reference"
) {
  const { renderReferenceDesk } = await import("./reference-desk-shell.tsx")
  const { webPreferences } = await import("../src/components/theme-provider.tsx")
  webPreferences.apply(preferences)
  await renderReferenceDesk(language, examples)
} else if (
  examples === "desk-shell" ||
  examples === "desk-inbox" ||
  examples === "desk-decisions" ||
  examples === "desk-submissions" ||
  examples === "desk-account"
) {
  const { mountDeskExample } = await import("@easter-review-desk/test-fixtures/browser/desk-state")
  await mountDeskExample(language, examples, { logo, inverseLogo, mark })
} else if (examples === "reference" || examples === "complex-reference" || examples === "marks-reference" || examples === "review-reference"
  || examples === "images-reference" || examples === "batches-reference") {
  const { renderReference } = await import("./reference-controls.tsx")
  await renderReference(language, examples)
} else {
  await mountControls(language, examples === "shared" ? { logo, inverseLogo, mark }
    : examples === "complex" || examples === "marks" || examples === "review" || examples === "images" || examples === "batches" ? examples : undefined)
}
if (examples !== "desk-shell" && examples !== "desk-shell-reference") requestAnimationFrame(() => {
  requestAnimationFrame(() => document.getElementById("splash")?.dispatchEvent(new Event("app-ready")))
})
