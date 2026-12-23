import { createTranslations, getI18n, setI18n } from "@easter-review-desk/i18n/runtime"
import { afterEach, expect, it } from "@effect/vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Options } from "@/screens/options/options.tsx"

const previous = getI18n()
afterEach(() => { setI18n(previous) })

it("renders the address field on the first render, before the stored address is read", async () => {
  const translations = await createTranslations("hu", { lang: "" })
  const pending = { get: () => new Promise<Record<string, unknown>>(() => {}), set: () => Promise.resolve() }
  const markup = renderToStaticMarkup(<Options storage={pending} />)
  expect(markup).toContain("<h1>Kapcsolat a Review Deskkel</h1>")
  expect(markup).toContain("a jelölések beküldéséhez")
  expect(markup).toContain('id="desk-server-url"')
  expect(markup).toContain('placeholder="https://desk.example.com"')
  expect(markup).toContain('aria-invalid="false"')
  expect(markup).toContain("A Desk szerver címe")
  expect(markup).toContain("API-kulcs")
  expect(markup).toContain("Mentés")
  expect(markup).not.toContain("Elmentve")

  await translations.changeLanguage("en")
  const english = renderToStaticMarkup(<Options storage={pending} />)
  expect(english).toContain("<h1>Connect to Review Desk</h1>")
  expect(english).toContain("Desk server address")
  expect(english).toContain("API key")
  expect(english).toContain("Save")
  expect(english).not.toContain("Saved")
  expect(english).not.toContain("Mentés")
})
