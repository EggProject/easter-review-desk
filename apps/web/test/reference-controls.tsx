import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { exampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { createRoot } from "react-dom/client"
import { DirectionProvider } from "../src/components/ui/direction"
import { ReferenceChoices } from "./reference-choices.tsx"
import { ReferenceLayout } from "./reference-layout.tsx"
import { ReferenceActions } from "./reference-actions.tsx"
import { ReferenceMedia } from "./reference-media.tsx"
import { ReferenceFeedback } from "./reference-feedback.tsx"
import { ReferenceFields } from "./reference-fields.tsx"
import { ReferenceOverlays } from "./reference-overlays.tsx"

export async function renderReference(language: Language, complex = false) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  const translations = await createTranslations(language)
  document.documentElement.lang = language
  const labels = exampleLabels(translations.getFixedT(language, "web"))
  const application = createRoot(root)
  application.render(
    <DirectionProvider direction="ltr">
      <main className="control-examples">
        {complex ? (
          <>
            <ReferenceChoices labels={labels} />
            <ReferenceLayout labels={labels} />
            <ReferenceActions labels={labels} />
            <ReferenceMedia />
          </>
        ) : (
          <>
            <ReferenceFeedback labels={labels} />
            <ReferenceFields labels={labels} />
            <ReferenceOverlays labels={labels} />
          </>
        )}
      </main>
    </DirectionProvider>,
  )
  window.addEventListener("pagehide", () => { application.unmount() }, { once: true })
}
