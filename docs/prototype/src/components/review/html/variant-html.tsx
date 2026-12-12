import type { RefObject } from "react"
import { markersOfOption } from "@/lib/mark-view"
import type { HtmlBundle, Option, VariantsReview } from "@/lib/types"
import type { VariantMarkControls } from "../variants/variant-dialog"
import { HtmlMarkingViewer } from "./html-marking-viewer"

export function VariantHtml({
  review,
  option,
  cancelRef,
}: {
  review: VariantsReview
  option: Option & { bundle: HtmlBundle }
  cancelRef: RefObject<VariantMarkControls | null>
}) {
  return (
    <HtmlMarkingViewer
      review={review}
      cancelRef={cancelRef}
      panes={[
        {
          id: option.id,
          label: option.label,
          bundle: option.bundle,
          location: { optionId: option.id },
          marks: markersOfOption(review, option.id),
        },
      ]}
    />
  )
}
