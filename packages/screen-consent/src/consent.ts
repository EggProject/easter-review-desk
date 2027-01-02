import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@easter-review-desk/ui-card/card"

const CLASSES = {
  screen: "review-desk-consent",
  card: "review-desk-consent-card",
  content: "review-desk-consent-content",
  details: "review-desk-consent-details",
  term: "review-desk-consent-term",
  value: "review-desk-consent-value",
  text: "review-desk-consent-text",
  offline: "review-desk-consent-offline",
  failed: "review-desk-consent-failed",
  footer: "review-desk-consent-footer"
} as const

const BUTTON_SLOT = "button" as const

/**
 * The localized texts of the consent screen. The caller supplies every
 * translation; the package carries no copy.
 */
export const ConsentLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  confirm: Schema.NonEmptyString,
  client: Schema.NonEmptyString,
  redirect: Schema.NonEmptyString,
  permissions: Schema.NonEmptyString,
  offline: Schema.NonEmptyString,
  failed: Schema.NonEmptyString,
  reject: Schema.NonEmptyString,
  allow: Schema.NonEmptyString
})
export type ConsentLabels = typeof ConsentLabels.Type

/**
 * The data and state of the consent screen. `clientId` and `redirectUri` hold
 * the request values shown to the reviewer, `null` when the request did not
 * name them. `offlineAccess` shows the offline scope notice, `pending`
 * disables both decisions and `failed` shows the failure alert.
 */
export const ConsentProps = Schema.Struct({
  clientId: Schema.NullOr(Schema.String),
  redirectUri: Schema.NullOr(Schema.String),
  offlineAccess: Schema.optional(Schema.Boolean),
  pending: Schema.optional(Schema.Boolean),
  failed: Schema.optional(Schema.Boolean),
  labels: ConsentLabels
})
export type ConsentProps = typeof ConsentProps.Type

/**
 * The decisions the consent screen reports to its parent. Each press sends
 * one `RequestedDecision` and performs no request itself.
 */
export const ConsentEvents = UiSchema.TaggedEnum({
  RequestedDecision: { accept: Schema.Boolean }
})
export type ConsentEvents = typeof ConsentEvents.Type

const ConsentMessage = UiSchema.TaggedEnum({
  PressedReject: {},
  PressedAllow: {}
})

/**
 * The consent screen shared by the review clients. It shows the client, the
 * redirect address and the permissions of a displayed request, the optional
 * offline scope notice and failure alert, and reports the allow or reject
 * decision as a typed event. The caller supplies the displayed values and
 * every text, owns the pending and failed state and performs the decision
 * request.
 */
export const Consent = Html.component({
  name: "Consent",
  props: ConsentProps,
  model: Schema.Null,
  message: ConsentMessage,
  events: ConsentEvents
}).make({
  init: () => null,
  update: {
    PressedReject: ($) =>
      $.emit(ConsentEvents.RequestedDecision({ accept: false })),
    PressedAllow: ($) =>
      $.emit(ConsentEvents.RequestedDecision({ accept: true }))
  },
  view: (h) => {
    const { labels } = h.props
    const pending = h.props.pending === true
    const clientId = h.props.clientId
    const redirectUri = h.props.redirectUri
    const allowDisabled = pending ||
      clientId === null ||
      clientId === "" ||
      redirectUri === null ||
      redirectUri === ""

    return h.main.class(CLASSES.screen).children(
      Card(h).class(CLASSES.card).children(
        CardHeader(h).children(
          CardTitle(h).children(labels.title),
          CardDescription(h).children(labels.confirm)
        ),
        CardContent(h).class(CLASSES.content).children(
          h.dl.class(CLASSES.details).children(
            h.dt.class(CLASSES.term).children(labels.client),
            h.dd.class(CLASSES.value).children(clientId ?? undefined),
            h.dt.class(CLASSES.term).children(labels.redirect),
            h.dd.class(CLASSES.value).children(redirectUri ?? undefined)
          ),
          h.p.class(CLASSES.text).children(labels.permissions),
          h.props.offlineAccess === true
            ? h.p.class(CLASSES.offline).children(labels.offline)
            : undefined,
          h.props.failed === true
            ? h.p
                .class(CLASSES.failed)
                .attr("role", "alert")
                .children(labels.failed)
            : undefined
        ),
        CardFooter(h).class(CLASSES.footer).children(
          Button(h, {
            variant: "outline",
            props: { disabled: pending },
            onPress: ConsentMessage.PressedReject()
          })
            .attr("data-slot", BUTTON_SLOT)
            .children(labels.reject),
          Button(h, {
            props: { disabled: allowDisabled },
            onPress: ConsentMessage.PressedAllow()
          })
            .attr("data-slot", BUTTON_SLOT)
            .children(labels.allow)
        )
      )
    )
  }
})
