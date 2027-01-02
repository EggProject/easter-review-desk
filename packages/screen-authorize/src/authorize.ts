import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  Consent,
  ConsentEvents,
  ConsentLabels,
  ConsentProps
} from "@easter-review-desk/screen-consent/consent"

export const AuthorizeLabels = ConsentLabels
export type AuthorizeLabels = ConsentLabels

export const AuthorizeProps = ConsentProps
export type AuthorizeProps = ConsentProps

export const AuthorizeEvents = ConsentEvents
export type AuthorizeEvents = typeof AuthorizeEvents.Type

const AuthorizeMessage = UiSchema.TaggedEnum({
  Decided: { accept: Schema.Boolean }
})

/**
 * The authorization screen shared by the review clients. It composes the
 * public consent entry, passes the caller's request data, labels and state to
 * it, and forwards each allow or reject decision as a typed event. The caller
 * supplies the displayed values, owns the pending and failed state, performs
 * the decision request and passes the result back as props.
 */
export const Authorize = Html.component({
  name: "Authorize",
  props: AuthorizeProps,
  model: Schema.Null,
  message: AuthorizeMessage,
  events: AuthorizeEvents
}).make({
  init: () => null,
  update: {
    Decided: ($, { accept }) =>
      $.emit(AuthorizeEvents.RequestedDecision({ accept }))
  },
  view: (h) =>
    Consent(h, {
      props: h.props,
      onEmit: {
        RequestedDecision: ({ accept }) => AuthorizeMessage.Decided({ accept })
      }
    })
})
