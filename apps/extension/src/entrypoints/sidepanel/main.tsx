import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { keyConnection } from "../../config/key.ts"
import { config } from "../../config/settings.ts"
import { followPagePreferences } from "@easter-review-desk/extension-sign-in/follow"
import { createRoot } from "react-dom/client"
import { LivePanel } from "../../screens/sidepanel/panel.tsx"
import "../../screens/styles.css"
import "./height.css"

const root = document.getElementById("root")
if (root) {
  const storage = preferenceStorage(config.storageArea)
  const connection = keyConnection(storage)
  void followPagePreferences("sidePanel", connection, storage).then(preferences => {
    createRoot(root).render(<LivePanel connection={connection} preferences={preferences} />)
  })
}
