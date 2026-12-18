import { expect, it } from "@effect/vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Options } from "../../entrypoints/options/options.tsx"

it("renders the address field on the first render, before the stored address is read", () => {
  const pending = { get: () => new Promise<Record<string, unknown>>(() => {}), set: () => Promise.resolve() }
  const markup = renderToStaticMarkup(<Options storage={pending} />)
  expect(markup).toContain('id="desk-server-url"')
  expect(markup).toContain("Mentés")
})
