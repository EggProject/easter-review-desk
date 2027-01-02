import { Effect, Schema } from "effect"
import {
  Command as EffectCommand,
  Mount,
  UiSchema,
  View
} from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"

export const ToastType = Schema.Literals(["error", "success", "warning", "info"])

export type ToastType = typeof ToastType.Type

export const ToastProps = Schema.Struct({
  type: Schema.optional(ToastType),
  typeLabel: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  description: Schema.optional(Schema.NonEmptyString),
  actionLabel: Schema.optional(Schema.NonEmptyString),
  closeLabel: Schema.NonEmptyString
})

export type ToastProps = typeof ToastProps.Type

export const ToastEvents = UiSchema.TaggedEnum({
  Dismissed: {},
  ActionPressed: {}
})

export type ToastEvents = typeof ToastEvents.Type

const ToastMessage = UiSchema.TaggedEnum({
  PressedClose: {},
  PressedAction: {},
  PressedEscape: {}
})

const classOf = (slot: string) => "review-desk-" + slot

const ROUND_STROKE = "round" as const

const svg = <Message>(h: Html.Tags<Message>) =>
  h.svg.attrs({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": String(2),
    "stroke-linecap": ROUND_STROKE,
    "stroke-linejoin": ROUND_STROKE,
    "aria-hidden": "true"
  })

const path = <Message>(h: Html.Tags<Message>, d: string) =>
  h.path.attr("d", d)

const circle = <Message>(
  h: Html.Tags<Message>,
  cx: number,
  cy: number,
  radius: number
) =>
  h.circle.attrs({
    cx: String(cx),
    cy: String(cy),
    r: String(radius)
  })

const closeIcon = <Message>(h: Html.Tags<Message>) =>
  svg(h).children(
    path(h, "M18 6 6 18"),
    path(h, "m6 6 12 12")
  )

const toastIcon = <Message>(h: Html.Tags<Message>, type: ToastType) => {
  switch (type) {
    case "error":
      return svg(h).children(
        path(h, "m15 9-6 6"),
        path(
          h,
          "M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z"
        ),
        path(h, "m9 9 6 6")
      )
    case "success":
      return svg(h).children(
        circle(h, 12, 12, 10),
        path(h, "m9 12 2 2 4-4")
      )
    case "warning":
      return svg(h).children(
        path(
          h,
          "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
        ),
        path(h, "M12 9v4"),
        path(h, "M12 17h.01")
      )
    case "info":
      return svg(h).children(
        circle(h, 12, 12, 10),
        path(h, "M12 16v-4"),
        path(h, "M12 8h.01")
      )
  }
}

export const Toast = Html.component({
  name: "Toast",
  props: ToastProps,
  model: Schema.Null,
  message: ToastMessage,
  events: ToastEvents
}).make({
  init: () => null,
  update: {
    PressedClose: ($) => $.emit(ToastEvents.Dismissed()),
    PressedAction: ($) => $.emit(ToastEvents.ActionPressed()),
    PressedEscape: ($) => $.emit(ToastEvents.Dismissed())
  },
  view: (h) => {
    const type = h.props.type ?? "info"
    const description = h.props.description
    const actionLabel = h.props.actionLabel
    return h.div
      .class(classOf("toast"))
      .attrs({
        "data-slot": "toast",
        "data-type": type,
        role: "group",
        "aria-label": h.props.typeLabel
      })
      .on(
        "keydown",
        ({ key, composing, editable }) =>
          key === "Escape" && !composing && !editable
            ? ToastMessage.PressedEscape()
            : undefined,
        { preventDefault: true }
      )
      .children(
        h.div
          .class(classOf("toast-content"))
          .attr("data-slot", "toast-content")
          .children(
            h.span
              .class(classOf("toast-icon"))
              .attr("data-slot", "toast-icon")
              .children(toastIcon(h, type)),
            h.div.class(classOf("toast-body")).children(
              h.div
                .class(classOf("toast-title"))
                .attr("data-slot", "toast-title")
                .children(h.props.title),
              description === undefined
                ? undefined
                : h.div
                  .class(classOf("toast-description"))
                  .attr("data-slot", "toast-description")
                  .children(description),
              actionLabel === undefined
                ? undefined
                : Button(h, {
                  onPress: ToastMessage.PressedAction()
                })
                  .class(classOf("toast-action"))
                  .attr("data-slot", "toast-action")
                  .children(actionLabel)
            ),
            Button(h, {
              onPress: ToastMessage.PressedClose()
            })
              .class(classOf("toast-close"))
              .attrs({
                "data-slot": "toast-close",
                "aria-label": h.props.closeLabel
              })
              .children(closeIcon(h))
          )
      )
  }
})

export const ToasterProps = Schema.Struct({
  label: Schema.NonEmptyString,
  notificationsKeyCode: Schema.optional(Schema.NonEmptyString)
})

export type ToasterProps = typeof ToasterProps.Type

const ToasterRegionProps = Schema.Struct({
  ...ToasterProps.fields,
  hasNotifications: Schema.Boolean
})

type ToasterRegionProps = typeof ToasterRegionProps.Type

const ToasterMessage = UiSchema.TaggedEnum({
  PressedNotificationsKey: {},
  PressedEscape: {}
})

const ToasterRegionReference = Html.ref("ToasterRegion", "section")

// Return focus only if the notification list owned it when it emptied.
// Leaving the list by Tab or by clicking elsewhere keeps the new focus.
const TrackToasterFocus = Mount.make(
  "TrackToasterFocus",
  {},
  (region: HTMLElement) => Effect.acquireRelease(
    Effect.sync(() => {
      let previous: HTMLElement | null = null
      const events = new AbortController()
      region.addEventListener("focusin", event => {
        if (event.relatedTarget instanceof HTMLElement && !region.contains(event.relatedTarget)) {
          previous = event.relatedTarget
        }
      }, { signal: events.signal })
      region.addEventListener("focusout", event => {
        if (event.relatedTarget instanceof Node && !region.contains(event.relatedTarget)) previous = null
      }, { signal: events.signal })
      return () => {
        events.abort()
        if (previous?.isConnected) previous.focus({ preventScroll: true })
      }
    }),
    release => Effect.sync(release)
  ).pipe(Effect.andThen(Effect.never))
)

const ToasterRegion = Html.component({
  name: "ToasterRegion",
  props: ToasterRegionProps,
  model: Schema.Null,
  message: ToasterMessage,
  events: UiSchema.TaggedEnum({ Dismissed: {} }),
  slots: ["toasts"] as const
}).make({
  init: () => null,
  update: {
    PressedEscape: ($) => $.emit({ _tag: "Dismissed" }),
    PressedNotificationsKey: ($) =>
      $.run(
        HtmlCommand.Focus.make({ ref: ToasterRegionReference }).pipe(
          EffectCommand.asNoop
        )
      )
  },
  subscriptions: ({ props }) => {
    const notificationsKeyCode = props.notificationsKeyCode
    return [
      notificationsKeyCode !== undefined &&
        HtmlSubscription.onDocument(
          "keydown",
          ({ code }) =>
            props.hasNotifications && code === notificationsKeyCode
              ? ToasterMessage.PressedNotificationsKey()
              : undefined,
          { preventDefault: true }
        )
    ]
  },
  view: (h) => {
    const region = h.section
      .class(classOf("toaster"))
      .ref(ToasterRegionReference)
      .on("keydown", event =>
        event.key === "Escape" && !event.composing && !event.editable && h.props.hasNotifications
          ? ToasterMessage.PressedEscape()
          : undefined, { preventDefault: true })
      .attrs({
        "data-slot": "toaster",
        role: "region",
        "aria-label": h.props.label,
        "aria-live": "polite",
        "aria-relevant": "additions text",
        "aria-atomic": "false",
        tabindex: String(-1)
      })
      .children(h.slots.toasts)
    return h.props.hasNotifications ? region.onMount(TrackToasterFocus()) : region
  }
})

export const Toaster = <
  Message,
  const Children extends View.Children<Message> = []
>(
  h: Html.H<Message>,
  options: {
    readonly props: ToasterProps
    readonly onDismiss?: Message
    readonly children?: Children
  }
) => {
  const children = options.children ?? []
  const hasNotifications = View.children<Message>(children).length > 0
  return ToasterRegion(h, {
    props: { ...options.props, hasNotifications },
    onEmit: () => options.onDismiss,
    slots: { toasts: children }
  })
}
