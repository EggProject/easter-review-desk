import { config } from "../../config/settings.ts"
import { followPreferences } from "../../preferences/follow.ts"
import { createRoot } from "react-dom/client"
import { LivePanel } from "../../screens/sidepanel/panel.tsx"
import "../../screens/sidepanel/style.css"

const root = document.getElementById("root")
if (root) {
  const preferences = followPreferences(chrome.storage[config.storageArea])
  createRoot(root).render(<LivePanel preferences={preferences} />)
}
