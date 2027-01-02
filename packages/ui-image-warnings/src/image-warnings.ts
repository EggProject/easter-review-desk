import type { Side, Shot } from "@easter-review-desk/domain-schemas/media"
import { shotAt } from "@easter-review-desk/review-state/lib/image-view"
import { widthMismatch } from "@easter-review-desk/review-state/lib/review-logic"
import {
  Alert,
  AlertDescription,
  AlertTitle
} from "@easter-review-desk/ui-alert/alert"
import { Schema } from "effect"
import type { Html } from "effect/ui/html"

const WARNING_ICON_CLASS = "lucide lucide-triangle-exclamation-point lucide-alert-triangle lucide-triangle-alert"
const WARNINGS_TEST_ID = "image-warnings"

const CLASSES = {
  root: "review-desk-image-warnings",
  side: "review-desk-image-warnings-side"
} as const

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

/**
 * The translated title shown when a shot's measured width differs from the
 * width it was taken at.
 */
export const ImageWarningsLabels = Schema.Struct({
  widthMismatch: Schema.NonEmptyString
})

export type ImageWarningsLabels = typeof ImageWarningsLabels.Type

/**
 * The options of the image warnings view: the review sides, the selected
 * pixel width, the translated warning title and the caller's formatter for
 * the measured-width line of one mismatched shot.
 */
export interface ImageWarningsOptions {
  readonly sides: ReadonlyArray<Side>
  readonly width: number
  readonly labels: ImageWarningsLabels
  readonly formatMeasured: (side: Side, shot: Shot) => string
}

const triangleAlertIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(
      WARNING_ICON_CLASS
    )
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
      ),
      h.path.attr("d", "M12 9v4"),
      h.path.attr("d", "M12 17h.01")
    )

/**
 * The shared image warnings view of the web application and the Chrome
 * extension. For each side that has a shot at the selected width it renders a
 * side container; a shot whose measured width differs from its width shows a
 * warning alert with the caller's translated title and measured-width line.
 * The caller supplies every text and formatting rule; the view holds no state
 * and emits no events.
 */
export const ImageWarnings = <Message>(
  h: Html.H<Message>,
  options: ImageWarningsOptions
) => {
  const labels = options.labels
  return h.div
    .class(CLASSES.root)
    .attr("data-testid", WARNINGS_TEST_ID)
    .children(
      options.sides.map((side) => {
        const shot = shotAt(side, options.width)
        if (shot === undefined) return undefined
        return h.div
          .key(side.id)
          .class(CLASSES.side)
          .children(
            widthMismatch(shot)
              ? Alert(h, "warning")
                  .attr("data-testid", "image-width-warning")
                  .children(
                    triangleAlertIcon(h),
                    AlertTitle(h).children(labels.widthMismatch),
                    AlertDescription(h).children(
                      options.formatMeasured(side, shot)
                    )
                  )
              : undefined
          )
      })
    )
}
