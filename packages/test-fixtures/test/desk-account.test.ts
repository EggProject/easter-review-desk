import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { AccountExample } from "../src/browser/desk-account.ts"
import { AuthenticationLabels, authenticationLabels, consentRequest } from "../src/browser/desk-auth.ts"

it.each(["hu", "en"] as const)("supplies the sign-in, permission and account text in %s", async language => {
  const labels = await authenticationLabels(language)
  expect(Schema.is(AuthenticationLabels)(labels)).toBe(true)
  expect(labels.consent.reject).not.toBe(labels.consent.allow)
  expect(labels.signIn.failure.invalid).not.toBe(labels.signIn.failure.offline)
  expect(labels.account.revoke).not.toBe(labels.account.create)
  expect(labels.account.open).not.toBe(labels.account.close)
})

it("requests offline access only for a complete scope word", () => {
  const empty = new URLSearchParams()
  expect(consentRequest(empty)).toStrictEqual({ clientId: null, redirectUri: null, offlineAccess: false })
  const search = new URLSearchParams({
    client_id: "example",
    redirect_uri: "https://example.test/complete",
    scope: "openid offline_access",
  })
  expect(consentRequest(search)).toStrictEqual({
    clientId: "example", redirectUri: "https://example.test/complete", offlineAccess: true,
  })
  search.set("scope", "openid no_offline_access")
  expect(consentRequest(search).offlineAccess).toBe(false)
})

it.effect("removes the displayed key and its row after revocation", () =>
  Effect.gen(function*() {
    const labels = yield* Effect.promise(() => authenticationLabels("en"))
    const play = yield* HtmlPlay.make(AccountExample, {
      labels, view: "account", clientId: null, redirectUri: null, offlineAccess: false,
    })
    const button = (name: string) => HtmlLocator.role("button", { name })
    const created = HtmlLocator.label(labels.account.created)
    const revoke = button(labels.account.revoke)
    yield* play.click(button(labels.account.open))
    yield* play.type(HtmlLocator.label(labels.account.keyName), "Example")
    yield* play.click(button(labels.account.create))
    yield* play.expect(created).toHaveValue("example-1")
    yield* play.expect(revoke).toExist()
    yield* play.click(revoke)
    yield* play.expect(revoke).toBeAbsent()
    yield* play.expect(created).toBeAbsent()
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
)
