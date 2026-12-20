import { config } from "../../config/settings.ts"
import { createRoot } from "react-dom/client"
import { Options } from "../../screens/options/options.tsx"
import "../../screens/options/style.css"

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(<Options storage={chrome.storage[config.storageArea]} />)
}
