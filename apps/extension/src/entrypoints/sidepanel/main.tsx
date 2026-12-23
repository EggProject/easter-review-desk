import { followPagePreferences } from "../../preferences/follow.ts"
import { createRoot } from "react-dom/client"
import { LivePanel } from "../../screens/sidepanel/panel.tsx"
import "../../screens/sidepanel/style.css"

const root = document.getElementById("root")
if (root) {
  void followPagePreferences("sidePanel").then(preferences => {
    createRoot(root).render(<LivePanel preferences={preferences} />)
  })
}
