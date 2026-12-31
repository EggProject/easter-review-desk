import { createTranslations } from "@easter-review-desk/translations/translations"
import { serverText } from "@easter-review-desk/translations/server"
import { afterEach, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
})

it("keeps the language and resource changes of independent translators separate", async () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  const settings = { defaultLanguage: "en", defaultNamespace: "common", namespaces: ["web", "extension", "common"] } as const
  const english = await createTranslations(settings)
  const other = await createTranslations(settings)
  await other.changeLanguage("hu")
  const failure = { _tag: "RequestFailed", status: 503 } as const
  expect(serverText(other.t, failure)).toBe("A kérés sikertelen (HTTP 503).")
  expect(serverText(english.t, failure)).toBe("The request failed (HTTP 503).")
  other.removeResourceBundle("en", "web")
  expect(english.t("web:language")).toBe("Language")
  expect(fetch).not.toHaveBeenCalled()
})
