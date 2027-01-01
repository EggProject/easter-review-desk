import { randomBytes } from "node:crypto"
import { expect } from "@effect/vitest"
import { Effect } from "effect"
import { json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { config as settings } from "../../src/settings.ts"

export const refused = Effect.fnUntraced(function* (response: Response, reason: "UntrustedOrigin" | "UntrustedHost") {
  expect(response.status).toBe(403)
  expect(yield* Effect.promise(() => response.text())).toBe(JSON.stringify({ _tag: "RequestRefused", reason }))
})

const tokenPath = "/api/auth/oauth2/token"
const tokenRequestBody = (desk: string, origin: string) => {
  const id = origin.slice("chrome-extension://".length)
  return new URLSearchParams({
    grant_type: "authorization_code",
    code: randomBytes(32).toString("base64url"),
    client_id: "review-desk-extension@" + desk,
    redirect_uri: `https://${id}.chromiumapp.org/`,
    code_verifier: randomBytes(32).toString("base64url"),
    resource: new URL("/api/extension", desk).href,
  }).toString()
}

export const checkTokenTrust = (url: URL, desk: string, htmlHost: string, htmlAddress?: URL) =>
  Effect.gen(function* () {
    const deskHost = new URL(desk).host
    const send = (base: URL, path: string, init: {
      readonly origin?: string
      readonly host?: string
      readonly method?: string
      readonly body?: string
    }) => Effect.promise(() => fetch(new URL(path, base), {
      method: init.method ?? "POST",
      headers: {
        host: init.host ?? deskHost,
        ...(init.origin === undefined ? {} : { origin: init.origin }),
        ...(init.body === undefined ? {} : { "content-type": "application/x-www-form-urlencoded" }),
      },
      ...(init.body === undefined ? {} : { body: init.body }),
    }))
    const expectNotOriginRefusal = Effect.fnUntraced(function* (response: Response) {
      expect(yield* Effect.promise(() => response.text())).not.toContain("RequestRefused")
    })
    const [installed, unpacked] = settings.auth.extensionOrigins
    expect(installed).not.toBe(unpacked)
    for (const origin of [installed, unpacked]) {
      const response = yield* send(url, tokenPath, { origin, body: tokenRequestBody(desk, origin) })
      expect(response.status, origin).toBe(400)
      expect(response.headers.get("cache-control") ?? "").toContain("no-store")
      expect(yield* json(response)).toMatchObject({ error: "invalid_grant" })
    }
    const foreign = `chrome-extension://${"a".repeat(32)}`
    expect(settings.auth.extensionOrigins).not.toContain(foreign)
    yield* refused(yield* send(url, tokenPath, { origin: foreign, body: tokenRequestBody(desk, foreign) }), "UntrustedOrigin")
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      yield* refused(yield* send(url, tokenPath, { origin: installed, method, body: tokenRequestBody(desk, installed) }), "UntrustedOrigin")
    }
    for (const path of ["/api/auth/oauth2/authorize", "/api/auth/oauth2/token/", "/api/auth/oauth2/revoke"]) {
      yield* refused(yield* send(url, path, { origin: installed, body: tokenRequestBody(desk, installed) }), "UntrustedOrigin")
    }
    for (const host of ["foreign.example", htmlHost]) {
      yield* refused(yield* send(url, tokenPath, { origin: installed, host, body: tokenRequestBody(desk, installed) }), "UntrustedHost")
    }
    if (htmlAddress) {
      yield* refused(yield* send(htmlAddress, tokenPath, { origin: installed, host: htmlHost, body: tokenRequestBody(desk, installed) }), "UntrustedHost")
      yield* refused(yield* send(htmlAddress, tokenPath, { origin: installed, host: deskHost, body: tokenRequestBody(desk, installed) }), "UntrustedHost")
    }
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      yield* expectNotOriginRefusal(yield* send(url, tokenPath, { origin: installed, method }))
      yield* expectNotOriginRefusal(yield* send(url, tokenPath, { origin: foreign, method }))
    }
  })
