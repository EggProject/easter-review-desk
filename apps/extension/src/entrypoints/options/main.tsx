import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { keyConnection } from "../../config/key.ts"
import { followPagePreferences } from "@easter-review-desk/extension-sign-in/follow"
import { observeDeskChoices } from "@easter-review-desk/tab-drafts/observe"
import { config } from "../../config/settings.ts"
import { createRoot } from "react-dom/client"
import { Options } from "../../screens/options/options.tsx"
import "../../screens/options/style.css"

const root = document.getElementById("root")
if (root) {
  const storage = preferenceStorage(config.storageArea)
  const connection = keyConnection(storage)
  void followPagePreferences("options", connection, storage).then(preferences => {
    const stop = observeDeskChoices(connection, { preferences })
    window.addEventListener("pagehide", stop, { once: true })
    createRoot(root).render(<Options storage={storage} />)
  })
}
