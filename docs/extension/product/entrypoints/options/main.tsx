import { createRoot } from "react-dom/client"
import { Options } from "./options.tsx"
import "./style.css"

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(<Options storage={chrome.storage.local} />)
}
