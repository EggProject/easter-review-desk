import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { storageKey } from "@easter-review-desk/i18n/runtime"
import { controlLanguage, mountControls } from "@easter-review-desk/test-fixtures/browser/controls"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { config } from "../src/config/settings.ts"
import "../src/screens/options/style.css"
import "@easter-review-desk/ui-button/button.css"
import "@easter-review-desk/ui-dialog/dialog.css"

const theme = createThemePreference("dark", "extension")
theme.apply(undefined)
window.addEventListener("pagehide", () => { theme.dispose() }, { once: true })
const cached = await preferenceStorage(config.storageArea).get(storageKey).catch(() => undefined)
await mountControls(controlLanguage(undefined, cached?.[storageKey]))
