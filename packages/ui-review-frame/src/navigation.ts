import type { Html } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"

const CLASSES = {
  icon: "review-desk-review-frame-icon",
  iconButton: "review-desk-review-frame-icon-button",
  nav: "review-desk-review-frame-nav",
  next: "review-desk-review-frame-next"
} as const

export interface ReviewNavigationLabels {
  readonly queue: string
  readonly previous: string
  readonly next: string
  readonly position: string
  readonly waiting: string
}

export interface ReviewNavigationOptions<Msg> {
  readonly labels: ReviewNavigationLabels
  readonly inQueue: boolean
  readonly previousId?: string | undefined
  readonly nextId?: string | undefined
  readonly onOpen: (reviewId: string) => Msg
}

/**
 * The keyboard facts the frame acts on. A document `keydown` payload of
 * `effect/ui/html` satisfies it.
 */
export interface NavigationKeyPayload {
  readonly key: string
  readonly ctrl: boolean
  readonly meta: boolean
  readonly alt: boolean
  readonly repeat: boolean
  readonly defaultPrevented: boolean
  readonly modal: boolean
  readonly editable: boolean
}

/**
 * The frame action a document key requests. `[` and `]` step to the previous
 * and next waiting review, and Escape back. Keys typed into an editable
 * field, events already handled, events while a modal is open, repeats and
 * shortcuts with Meta, Control or Alt (except Alt with a symbol key) are
 * ignored.
 */
export type NavigationKeyIntent = "previous" | "next" | "back"

export const navigationKeyIntent = (
  payload: NavigationKeyPayload
): NavigationKeyIntent | undefined => {
  if (payload.defaultPrevented || payload.modal || payload.editable) {
    return undefined
  }
  if (payload.repeat || payload.meta) return undefined
  if (payload.alt) {
    if (!/^[^\p{L}\p{Nd}]$/u.test(payload.key)) return undefined
  } else if (payload.ctrl) {
    return undefined
  }
  const key = payload.key.toLowerCase()
  if (key === "[") return "previous"
  if (key === "]") return "next"
  if (key === "escape") return "back"
  return undefined
}

const ROUND_STROKE = "round" as const
const ICON_CLASS = CLASSES.icon

const iconAttributes = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": String(2),
  "stroke-linecap": ROUND_STROKE,
  "stroke-linejoin": ROUND_STROKE,
  "aria-hidden": "true" as const
}

const ChevronLeftIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(ICON_CLASS)
    .attrs({ ...iconAttributes, "data-icon": "inline-start" })
    .children(h.path.attr("d", "m15 18-6-6 6-6"))

const ChevronRightIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(ICON_CLASS)
    .attrs({ ...iconAttributes, "data-icon": "inline-end" })
    .children(h.path.attr("d", "m9 18 6-6-6-6"))

const iconButton = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly label: string
    readonly reviewId: string | undefined
    readonly onOpen: (reviewId: string) => Msg
  }
) =>
  Button(h, {
    variant: "outline",
    props: options.reviewId === undefined ? { disabled: true } : undefined,
    onPress:
      options.reviewId === undefined
        ? undefined
        : options.onOpen(options.reviewId)
  })
    .attr("data-slot", "button")
    .attr("aria-label", options.label)
    .class(CLASSES.iconButton)

/**
 * The queue navigation of the header: the previous and next waiting buttons
 * around the position while the review waits for the user, or the waiting
 * count with a next button for any other review.
 */
export const ReviewNavigation = <Msg>(
  h: Html.H<Msg>,
  options: ReviewNavigationOptions<Msg>
) => {
  const labels = options.labels
  if (!options.inQueue) {
    return h.nav
      .class(CLASSES.nav)
      .attr("aria-label", labels.queue)
      .children(
        h.span.children(labels.waiting),
        Button(h, {
          variant: "outline",
          props: options.nextId === undefined ? { disabled: true } : undefined,
          onPress:
            options.nextId === undefined
              ? undefined
              : options.onOpen(options.nextId)
        })
          .attr("data-slot", "button")
          .class(CLASSES.next)
          .children(labels.next)
      )
  }
  return h.nav
    .class(CLASSES.nav)
    .attr("aria-label", labels.queue)
    .children(
      iconButton(h, {
        label: labels.previous,
        reviewId: options.previousId,
        onOpen: options.onOpen
      }).children(ChevronLeftIcon(h)),
      h.span.children(labels.position),
      iconButton(h, {
        label: labels.next,
        reviewId: options.nextId,
        onOpen: options.onOpen
      }).children(ChevronRightIcon(h))
    )
}
