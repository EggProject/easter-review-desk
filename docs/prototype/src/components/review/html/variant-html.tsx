import { markersOfOption } from "@/lib/mark-view"
import type { HtmlBundle, Option, VariantsReview } from "@/lib/types"
import { HtmlMarkingViewer } from "./html-marking-viewer"

export function VariantHtml({
  review,
  option,
}: {
  review: VariantsReview
  option: Option & { bundle: HtmlBundle }
}) {
  return (
    <HtmlMarkingViewer
      review={review}
      panes={[
        {
          id: option.id,
          label: option.label,
          bundle: option.bundle,
          location: { optionId: option.id },
          marks: markersOfOption(review, option.id).filter(
            (mark) => mark.anchor
          ),
        },
      ]}
    />
  )
}
