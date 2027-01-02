import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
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
