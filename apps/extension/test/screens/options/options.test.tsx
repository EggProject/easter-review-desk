import { expect, it } from "@effect/vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Options } from "@/screens/options/options.tsx"

it("renders the address field on the first render, before the stored address is read", () => {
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
})
