import { identitySettings } from "@easter-review-desk/identity/settings"
import { Schema } from "effect"
import { preferencesResponse } from "@easter-review-desk/identity/identity"
import { expect, it } from "@effect/vitest"

it("returns only validated preferences and keeps the response out of caches", async () => {
  const expected = { theme: "eggproject", mode: "dark", language: "hu" }
  const response = preferencesResponse({ ...expected, email: "reader@example.invalid", role: "admin", id: "reader" })
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.json()).toStrictEqual(expected)
})

it("hides the retired theme and preserves the saved mode and language without caching", async () => {
  const response = preferencesResponse({
    theme: "klasszikus", mode: "dark", language: "hu", email: "reader@example.invalid", role: "admin", id: "reader",
  })
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.json()).toStrictEqual({ theme: null, mode: "dark", language: "hu" })
})

it("drops unavailable themes and malformed or missing preferences without dropping valid ones", async () => {
  for (const user of [{}, { mode: [], language: 0, theme: "unknown-theme" }, { mode: "other", theme: null }]) {
    expect(await preferencesResponse(user).json()).toStrictEqual({ theme: null, mode: null, language: null })
  }
  expect(await preferencesResponse({ theme: "unknown-theme", mode: "light" }).json())
    .toStrictEqual({ theme: null, mode: "light", language: null })
})

it("accepts identity settings independently of MCP file transfers", () => {
  const settings = {
    mcp: {
      skillUri: "skill://review-desk/SKILL.md",
      accessTokenExpiresIn: 3600, refreshTokenExpiresIn: 2592000,
      protocolVersion: "2026-07-28", legacyProtocolVersion: "2025-06-18", scope: "desk",
    },
    auth: {
      apiKeyRateLimitEnabled: false, secretFile: "auth.env", secretBytes: 32, attempts: 5, lockMs: 900000,
      extensionOrigins: ["chrome-extension://" + "a".repeat(32), "chrome-extension://" + "b".repeat(32)] as const,
    },
  }
  expect(Schema.decodeUnknownSync(identitySettings)(settings)).toStrictEqual(settings)
  const [first, second] = settings.auth.extensionOrigins
  for (const extensionOrigins of [undefined, null, [], [first], [first, first], [first, second, first],
    [first, "https://example.invalid"], [first, second + "/"], [123, second], ["chrome-extension://invalid", second]]) {
    expect(Schema.is(identitySettings)({ ...settings, auth: { ...settings.auth, extensionOrigins } })).toBe(false)
  }
})
