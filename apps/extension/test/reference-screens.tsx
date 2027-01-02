import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { createRoot } from "react-dom/client"
import { ReferenceOptions } from "./reference-options.tsx"
import { ReferencePanel } from "./reference-panel.tsx"

export async function renderExtensionReference(language: Language, panel: boolean) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing extension root")
  await createTranslations(language)
  document.documentElement.lang = language
  const application = createRoot(root)
  application.render(panel ? <ReferencePanel /> : <ReferenceOptions />)
  window.addEventListener("pagehide", () => { application.unmount() }, { once: true })
}
