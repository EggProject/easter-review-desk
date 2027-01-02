import type { Renderer } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { ReviewNavigation } from "./navigation.ts"
import type { ReviewNavigationLabels } from "./navigation.ts"

const CLASSES = {
  icon: "review-desk-review-frame-icon",
  header: "review-desk-review-frame-header",
  back: "review-desk-review-frame-back",
  heading: "review-desk-review-frame-heading",
  title: "review-desk-review-frame-title",
  badges: "review-desk-review-frame-badges",
  maximize: "review-desk-review-frame-maximize",
  iconButton: "review-desk-review-frame-icon-button",
  maximizedBar: "review-desk-review-frame-maximized-bar",
  maximizedTitle: "review-desk-review-frame-maximized-title",
  exit: "review-desk-review-frame-exit",
  exitKey: "review-desk-review-frame-exit-key"
} as const

const BACK_HEAD = "m12 19-7-7 7-7"
const BACK_LINE = "M19 12H5"

export interface ReviewFramePopupOptions {
  readonly sideOffset?: number | undefined
  readonly alignOffset?: number | undefined
}

export interface ReviewHeaderLabels extends ReviewNavigationLabels {
  readonly back: string
  readonly kind: string
  readonly status: string
  readonly full: string
  readonly fullHint: string
}

export interface ReviewHeaderOptions<Msg> {
  readonly title: string
  readonly issueKey: string
  readonly sessionId: string
  readonly labels: ReviewHeaderLabels
  readonly inQueue: boolean
  readonly previousId?: string | undefined
  readonly nextId?: string | undefined
  readonly popup?: ReviewFramePopupOptions | undefined
  readonly titleRef: Renderer.Ref<HTMLHeadingElement>
  readonly maximizeRef: Renderer.Ref<HTMLButtonElement>
  readonly onBack: Msg
  readonly onOpen: (reviewId: string) => Msg
  readonly onMaximize: Msg
  readonly onHintChange: (open: boolean) => Msg
}

export interface MaximizedBarOptions<Msg> {
  readonly title: string
  readonly exit: string
  readonly escape: string
  readonly exitRef: Renderer.Ref<HTMLButtonElement>
  readonly onExit: Msg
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

const ArrowLeftIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(ICON_CLASS)
    .attrs({ ...iconAttributes, "data-icon": "inline-start" })
    .children(
      h.path.attr("d", BACK_HEAD),
      h.path.attr("d", BACK_LINE)
    )

const MaximizeIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(ICON_CLASS)
    .attrs({ ...iconAttributes, "data-icon": "inline-start" })
    .children(
      h.path.attr("d", "M15 3h6v6"),
      h.path.attr("d", "m21 3-7 7"),
      h.path.attr("d", "m3 21 7-7"),
      h.path.attr("d", "M9 21H3v-6")
    )

const MinimizeIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(ICON_CLASS)
    .attrs({ ...iconAttributes, "data-icon": "inline-start" })
    .children(
      h.path.attr("d", "m14 10 7-7"),
      h.path.attr("d", "M20 10h-6V4"),
      h.path.attr("d", "m3 21 7-7"),
      h.path.attr("d", "M4 14h6v6")
    )

/**
 * The header of the review frame: the back button, the title with its kind,
 * issue, session and status badges, the full-screen button with its tooltip,
 * and the queue navigation.
 */
export const ReviewHeader = <Msg>(
  h: Html.H<Msg>,
  options: ReviewHeaderOptions<Msg>
) => {
  const labels = options.labels
  const popup = options.popup
  return h.header
    .class(CLASSES.header)
    .children(
      Button(h, { variant: "outline", onPress: options.onBack })
        .attr("data-slot", "button")
        .class(CLASSES.back)
        .children(ArrowLeftIcon(h), labels.back),
      h.div.class(CLASSES.heading).children(
        h.h1
          .class(CLASSES.title)
          .attr("tabindex", String(-1))
          .ref(options.titleRef)
          .children(options.title),
        h.div.class(CLASSES.badges).children(
          Badge(h, "secondary").children(labels.kind),
          Badge(h, "outline").children(options.issueKey),
          Badge(h, "outline").children(options.sessionId),
          Badge(h, "secondary").children(labels.status)
        )
      ),
      Tooltip(h, {
        props: {
          ...(popup?.sideOffset === undefined
            ? {}
            : { sideOffset: popup.sideOffset }),
          ...(popup?.alignOffset === undefined
            ? {}
            : { alignOffset: popup.alignOffset })
        },
        onEmit: {
          Opened: () => options.onHintChange(true),
          Closed: () => options.onHintChange(false)
        },
        view: (tooltip) =>
          h.div.class(CLASSES.maximize).children(
            tooltip.trigger(
              Button(h, { variant: "outline", onPress: options.onMaximize })
                .attr("data-slot", "button")
                .attr("aria-label", labels.full)
                .class(CLASSES.iconButton)
                .ref(options.maximizeRef)
                .children(MaximizeIcon(h))
            ),
            tooltip.positioner(h.div).children(
              tooltip.popup(h.div).children(
                labels.fullHint,
                tooltip.arrow(h.div)
              )
            )
          )
      }),
      ReviewNavigation(h, {
        labels,
        inQueue: options.inQueue,
        previousId: options.previousId,
        nextId: options.nextId,
        onOpen: options.onOpen
      })
    )
}

/**
 * The bar of the full-screen viewer: the title and the exit button that
 * names its Escape shortcut.
 */
export const MaximizedBar = <Msg>(
  h: Html.H<Msg>,
  options: MaximizedBarOptions<Msg>
) =>
  h.div.class(CLASSES.maximizedBar).children(
    h.h2.class(CLASSES.maximizedTitle).children(
      options.title
    ),
    Button(h, { variant: "outline", onPress: options.onExit })
      .attr("data-slot", "button")
      .class(CLASSES.exit)
      .ref(options.exitRef)
      .children(
        MinimizeIcon(h),
        options.exit,
        Kbd(h)
          .attr("data-icon", "inline-end")
          .class(CLASSES.exitKey)
          .children(options.escape)
      )
  )
