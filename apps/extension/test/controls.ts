import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { storageKey } from "@easter-review-desk/i18n/runtime"
import { controlLanguage, mountControls } from "@easter-review-desk/test-fixtures/browser/controls"
import inverseLogo from "@easter-review-desk/theme-boot/assets/logo-inverse.svg"
import logo from "@easter-review-desk/theme-boot/assets/logo.svg"
import mark from "@easter-review-desk/theme-boot/assets/mark.svg"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { config } from "../src/config/settings.ts"
import "../src/screens/styles.css"
import "@easter-review-desk/ui-button/button.css"
import "@easter-review-desk/ui-dialog/dialog.css"
import "@easter-review-desk/test-fixtures/browser/controls.css"
import "./controls.css"

const theme = createThemePreference("dark", "extension")
theme.apply(undefined)
window.addEventListener("pagehide", () => { theme.dispose() }, { once: true })
const cached = await preferenceStorage(config.storageArea).get(storageKey).catch(() => undefined)
const examples = new URLSearchParams(location.search).get("controls")
const language = controlLanguage(undefined, cached?.[storageKey])
const images = { logo, inverseLogo, mark }
if (examples === "panel" || examples === "panel-reference") {
  const { exampleMark } = await import("@easter-review-desk/test-fixtures/browser/extension-screens-samples")
  // The original scroll area measures its children on mount, before a cold image has dimensions.
  const preview = new Image()
  preview.src = exampleMark().dataUrl
  await preview.decode()
}
if (
  examples === "desk-shell" ||
  examples === "desk-inbox" ||
  examples === "desk-decisions" ||
  examples === "desk-submissions" ||
  examples === "desk-account"
) {
  const { mountDeskExample } = await import("@easter-review-desk/test-fixtures/browser/desk-state")
  await mountDeskExample(language, examples, images)
} else if (examples === "connection-reference" || examples === "panel-reference") {
  const { renderExtensionReference } = await import("./reference-screens.tsx")
  await renderExtensionReference(language, examples === "panel-reference")
} else if (examples === "connection" || examples === "panel") {
  const { mountExtensionScreen, settingsPageLayer } = await import("@easter-review-desk/test-fixtures/browser/extension-screens")
  const settingsPage = settingsPageLayer(() => chrome.runtime.openOptionsPage())
  await mountExtensionScreen(examples, language, images, config.protocols, settingsPage)
} else {
  await mountControls(language, examples === "shared" ? images : examples === "complex" || examples === "marks" || examples === "review" || examples === "images" || examples === "batches" ? examples : undefined)
}
