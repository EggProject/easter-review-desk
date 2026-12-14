import { createRoot } from "react-dom/client"
import { LivePanel } from "./panel.tsx"
import "./style.css"

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(<LivePanel />)
}
