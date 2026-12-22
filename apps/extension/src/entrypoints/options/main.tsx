import { followPreferences } from "../../preferences/follow.ts"
import { observeDeskChoices } from "../../live/submit/observe.ts"
import { config } from "../../config/settings.ts"
import { createRoot } from "react-dom/client"
import { Options } from "../../screens/options/options.tsx"
import "../../screens/options/style.css"

const storage = chrome.storage[config.storageArea]
const stop = observeDeskChoices({ preferences: followPreferences(storage) })
window.addEventListener("pagehide", stop, { once: true })
const root = document.getElementById("root")
if (root) {
  createRoot(root).render(<Options storage={storage} />)
}
