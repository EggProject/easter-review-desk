import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { sampleBundle } from "../../../../docs/prototype/src/lib/sample-html.ts"

test("the saved cart sample equals the prototype output", async () => {
  const bundle = sampleBundle({ id: "chrome-driver", flavor: "prototype", layout: "summary-right" })
  const saved = {
    "index.html": await readFile(new URL("index.html", import.meta.url), "utf8"),
    "style.css": await readFile(new URL("style.css", import.meta.url), "utf8"),
    "app.js": await readFile(new URL("app.js", import.meta.url), "utf8"),
  }
  expect(saved).toEqual(bundle.files)
})
