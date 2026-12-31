import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { cartBundle } from "../../fixtures/cart-bundle.ts"

test("the saved cart sample matches all three files of the right-hand summary", async () => {
  const bundle = cartBundle("summary-right")
  const saved = {
    "index.html": await readFile(new URL("index.html", import.meta.url), "utf8"),
    "style.css": await readFile(new URL("style.css", import.meta.url), "utf8"),
    "app.js": await readFile(new URL("app.js", import.meta.url), "utf8"),
  }
  expect(saved).toEqual(bundle.files)
})
