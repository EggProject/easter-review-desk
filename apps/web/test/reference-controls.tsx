import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { exampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { createRoot } from "react-dom/client"
import { DirectionProvider } from "../src/components/ui/direction"
import { ReferenceMarks } from "./reference-marks.tsx"
import { ReferenceReview } from "./reference-review.tsx"
import { ReferenceImages } from "./reference-review-images.tsx"
import { ReferenceBatches } from "./reference-review-batches.tsx"
import { ReferenceChoices } from "./reference-choices.tsx"
import { ReferenceLayout } from "./reference-layout.tsx"
import { ReferenceActions } from "./reference-actions.tsx"
import { ReferenceMedia } from "./reference-media.tsx"
import { ReferenceFeedback } from "./reference-feedback.tsx"
import { ReferenceFields } from "./reference-fields.tsx"
import { ReferenceOverlays } from "./reference-overlays.tsx"

export async function renderReference(language: Language, example: "reference" | "complex-reference" | "marks-reference" | "review-reference" | "images-reference" | "batches-reference") {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  const translations = await createTranslations(language)
  document.documentElement.lang = language
  const labels = exampleLabels(translations.getFixedT(language, "web"))
  const application = createRoot(root)
  application.render(
    <DirectionProvider direction="ltr">
      {example === "images-reference" ? <ReferenceImages />
        : example === "batches-reference" ? <ReferenceBatches />
        : example === "marks-reference" ? <ReferenceMarks /> : example === "review-reference" ? <ReferenceReview /> : (
      <main className="control-examples">
        {example === "complex-reference" ? (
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
      )}
    </DirectionProvider>,
  )
  window.addEventListener("pagehide", () => { application.unmount() }, { once: true })
}
