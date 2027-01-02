import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"
import { ErrorState } from "@easter-review-desk/ui-error-state/error-state"

const CLASSES = {
  screen: "review-desk-session-error",
  icon: "review-desk-session-error-icon"
} as const

const BUTTON_SLOT = "button" as const

const ICON_CLASS = "lucide lucide-refresh-cw " + CLASSES.icon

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
  "aria-hidden": "true",
  "data-icon": "inline-start"
} as const

const REFRESH_HEAD_PATH = "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"
const REFRESH_TOP_PATH = "M21 3v5h-5"
const REFRESH_TAIL_PATH =
  "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"
const REFRESH_BOTTOM_PATH = "M8 16H3v5"

const refreshIcon = <Message>(h: Html.H<Message>) =>
  h.svg.class(ICON_CLASS).attrs(ICON_ATTRIBUTES).children(
    h.path.attr("d", REFRESH_HEAD_PATH),
    h.path.attr("d", REFRESH_TOP_PATH),
    h.path.attr("d", REFRESH_TAIL_PATH),
    h.path.attr("d", REFRESH_BOTTOM_PATH)
  )

/**
 * The localized texts of the session error screen. The caller supplies every
 * translation; the package carries no copy.
 */
export const SessionErrorLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  retry: Schema.NonEmptyString
})
export type SessionErrorLabels = typeof SessionErrorLabels.Type

/**
 * The props of the session error screen: the caller's localized texts.
 */
export const SessionErrorProps = Schema.Struct({
  labels: SessionErrorLabels
})
export type SessionErrorProps = typeof SessionErrorProps.Type

/**
 * The retry request the session error screen reports to its parent. The
 * parent decides how to retry, for example by reloading the page.
 */
export const SessionErrorEvents = UiSchema.TaggedEnum({
  RequestedRetry: {}
})
export type SessionErrorEvents = typeof SessionErrorEvents.Type

const SessionErrorMessage = UiSchema.TaggedEnum({
  PressedRetry: {}
})

/**
 * The session error screen shared by the review clients: it shows the
 * localized failure title and description with the shared error state and a
 * default retry button carrying the refresh icon. Pressing retry emits
 * `RequestedRetry`; the screen performs no reload and knows no browser
 * location. The caller supplies every text and handles the retry.
 */
export const SessionError = Html.component({
  name: "SessionError",
  props: SessionErrorProps,
  model: Schema.Null,
  message: SessionErrorMessage,
  events: SessionErrorEvents
}).make({
  init: () => null,
  update: {
    PressedRetry: ($) => $.emit(SessionErrorEvents.RequestedRetry())
  },
  view: (h) => {
    const { labels } = h.props
    return h.main.class(CLASSES.screen).children(
      ErrorState(h, {
        title: labels.title,
        description: labels.description,
        action: Button(h, {
          props: { type: "button" },
          onPress: SessionErrorMessage.PressedRetry()
        })
          .attr("data-slot", BUTTON_SLOT)
          .children(refreshIcon(h), labels.retry)
      })
    )
  }
})
