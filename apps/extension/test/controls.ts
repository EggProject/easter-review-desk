import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { storageKey } from "@easter-review-desk/i18n/runtime"
import { controlLanguage, mountControls } from "@easter-review-desk/test-fixtures/browser/controls"
import inverseLogo from "@easter-review-desk/theme-boot/assets/logo-inverse.svg"
import logo from "@easter-review-desk/theme-boot/assets/logo.svg"
import mark from "@easter-review-desk/theme-boot/assets/mark.svg"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { config } from "../src/config/settings.ts"
import "../src/screens/options/style.css"
import "@easter-review-desk/ui-button/button.css"
import "@easter-review-desk/ui-dialog/dialog.css"
import "@easter-review-desk/test-fixtures/browser/controls.css"

const theme = createThemePreference("dark", "extension")
theme.apply(undefined)
window.addEventListener("pagehide", () => { theme.dispose() }, { once: true })
const cached = await preferenceStorage(config.storageArea).get(storageKey).catch(() => undefined)
const examples = new URLSearchParams(location.search).get("controls")
await mountControls(controlLanguage(undefined, cached?.[storageKey]), examples === "shared" ? { logo, inverseLogo, mark }
    : examples === "complex" || examples === "marks" || examples === "review" ? examples : undefined)
