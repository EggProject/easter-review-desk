import { followSystemMode } from "@easter-review-desk/theme/mode"
import { createRoot } from "react-dom/client"
import { LivePanel } from "../../screens/sidepanel/panel.tsx"
import "../../screens/sidepanel/style.css"

followSystemMode()
const root = document.getElementById("root")
if (root) {
  createRoot(root).render(<LivePanel />)
}
