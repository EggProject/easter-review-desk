import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Authorize } from "@easter-review-desk/screen-authorize/authorize"
import { SessionError } from "@easter-review-desk/screen-session-error/session-error"
import { SignIn } from "@easter-review-desk/screen-sign-in/sign-in"
import { Account } from "@easter-review-desk/ui-account/account"
import { Redacted, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { AuthenticationLabels, authenticationLabels, consentRequest } from "./desk-auth.ts"

const AccountExampleMessage = UiSchema.TaggedEnum({
  Rejected: {},
  Reset: {},
  Created: { name: Schema.String },
  Removed: { id: Schema.String },
  SignedOut: {},
  Retried: {},
})

const AccountExampleEvents = UiSchema.TaggedEnum({ Retry: {} })

export const AccountExample = Html.component({
  name: "AccountExample",
  restore: false,
  props: Schema.Struct({
    labels: AuthenticationLabels,
    view: Schema.NullOr(Schema.String),
    clientId: Schema.NullOr(Schema.String),
    redirectUri: Schema.NullOr(Schema.String),
    offlineAccess: Schema.Boolean,
  }),
  model: Schema.Struct({
    failed: Schema.Boolean,
    signedOut: Schema.Boolean,
    keys: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
    created: Schema.Redacted(Schema.String),
    next: Schema.Number,
  }),
  message: AccountExampleMessage,
  events: AccountExampleEvents,
}).make({
  init: () => ({ failed: false, signedOut: false, keys: [], created: Redacted.make(""), next: 1 }),
  update: {
    Rejected: $ => $.evolve({ failed: true }),
    Reset: $ => $.evolve({ failed: false, created: Redacted.make("") }),
    Created: ($, { name }) => $.evolve({
      keys: [...$.model.keys, { id: String($.model.next), name }],
      created: Redacted.make("example-" + String($.model.next)),
      next: $.model.next + 1,
    }),
    Removed: ($, { id }) => $.evolve({
      keys: $.model.keys.filter(entry => entry.id !== id),
      created: Redacted.make(""),
    }),
    SignedOut: $ => $.evolve({ signedOut: true, failed: false, keys: [], created: Redacted.make("") }),
    Retried: $ => $.emit(AccountExampleEvents.Retry()),
  },
  view: (h, model) => {
    const { view, labels, clientId, redirectUri, offlineAccess } = h.props
    if (view === "error") return SessionError(h, {
      props: { labels: labels.error },
      onEmit: { RequestedRetry: () => AccountExampleMessage.Retried() },
    })
    if (view === "consent") return Authorize(h, {
      props: { labels: labels.consent, clientId, redirectUri, offlineAccess, failed: model.failed },
      onEmit: { RequestedDecision: () => AccountExampleMessage.Rejected() },
    })
    if (view === "account" && !model.signedOut) return Account(h, {
      props: { labels: labels.account, keys: model.keys, created: model.created },
      onEmit: {
        ChangedOpen: () => AccountExampleMessage.Reset(),
        RequestedKeyCreation: ({ name }) => AccountExampleMessage.Created({ name }),
        RequestedKeyRevocation: ({ keyId }) => AccountExampleMessage.Removed({ id: keyId }),
        RequestedSignOut: () => AccountExampleMessage.SignedOut(),
      },
    })
    return SignIn(h, {
      props: { labels: labels.signIn, ...(model.failed ? { failure: "invalid" as const } : {}) },
      onEmit: { RequestedSignIn: () => AccountExampleMessage.Rejected() },
    })
  },
})

export async function accountExample(language: Language, root: HTMLElement) {
  const search = new URL(root.ownerDocument.baseURI).searchParams
  return BrowserHost.mount(AccountExample, {
    labels: await authenticationLabels(language),
    view: search.get("view"),
    ...consentRequest(search),
  }, root, { onEmit: () => { root.ownerDocument.defaultView?.location.reload() } })
}
