import { preferencesResponse } from "@easter-review-desk/identity/identity"
import { expect, it } from "@effect/vitest"

it("returns only validated preferences and keeps the response out of caches", async () => {
  const expected = { theme: "klasszikus", mode: "dark", language: "hu" }
  const response = preferencesResponse({ ...expected, email: "reader@example.invalid", role: "admin", id: "reader" })
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.json()).toStrictEqual(expected)
})

it("drops unavailable themes and malformed or missing preferences without dropping valid ones", async () => {
  for (const user of [{}, { mode: [], language: 0, theme: "unknown-theme" }, { mode: "other", theme: null }]) {
    expect(await preferencesResponse(user).json()).toStrictEqual({ theme: null, mode: null, language: null })
  }
  expect(await preferencesResponse({ theme: "unknown-theme", mode: "light" }).json())
    .toStrictEqual({ theme: null, mode: "light", language: null })
})
