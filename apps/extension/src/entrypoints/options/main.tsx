import { followPagePreferences } from "../../preferences/follow.ts"
import { observeDeskChoices } from "../../live/submit/observe.ts"
import { config } from "../../config/settings.ts"
import { createRoot } from "react-dom/client"
import { Options } from "../../screens/options/options.tsx"
import "../../screens/options/style.css"

const root = document.getElementById("root")
if (root) {
  void followPagePreferences("options").then(preferences => {
    const stop = observeDeskChoices({ preferences })
    window.addEventListener("pagehide", stop, { once: true })
    createRoot(root).render(<Options storage={chrome.storage[config.storageArea]} />)
  })
}
