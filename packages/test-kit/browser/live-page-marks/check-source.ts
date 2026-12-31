import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { readCommonTheme } from "../app-shell/measure.ts"
import { extension } from "../live-page-marks/config.ts"
import { readFile } from "node:fs/promises"
import { expect } from "@playwright/test"

const product = new URL("../../../../apps/extension/", import.meta.url)
const web = new URL("../../../../apps/web/", import.meta.url)

export async function checkPanelSource() {
  const panel = await readFile(new URL("src/screens/sidepanel/panel.tsx", product), "utf8")
  const card = await readFile(new URL("src/screens/sidepanel/mark-card.tsx", product), "utf8")
  const sources = [
    card,
    panel,
    await readFile(new URL("src/screens/sidepanel/target-select.tsx", product), "utf8"),
    await readFile(new URL("src/screens/sidepanel/submit-feedback.tsx", product), "utf8"),
  ]
  const extensionRequire = createRequire(new URL("package.json", product))
  const names = new Set<string>()
  for (const source of sources) {
    expect(source).not.toContain("@/components/ui/")
    for (const [, path, name] of source.matchAll(/from\s+["'](@easter-review-desk\/web\/ui\/([^"']+))["']/g)) {
      if (!name || !path) throw new Error("Missing panel component name")
      names.add(name)
      const shared = new URL(`src/components/ui/${name}.tsx`, web)
      expect(extensionRequire.resolve(path), `${name} uses the webapp component`).toBe(fileURLToPath(shared))
    }
  }
  for (const name of ["scroll-area", "textarea", "field", "select", "button", "separator", "alert", "card", "empty", "kbd", "spinner"]) {
    expect(names.has(name), `the panel imports the ${name} component`).toBe(true)
  }
  const rawColor =
    /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d+)?(?:\/\d+)?\b/
  expect(sources.join("\n"), "no raw colour utility in the panel").not.toMatch(rawColor)
  expect(card).toContain("var(--mark-${item.color})")

  const server = await startStaticServer(fileURLToPath(new URL("../../../../apps/web/dist/", import.meta.url)))
  try {
    const chrome = await launchChromeWithExtension(extension, undefined, [], "light")
    try {
      await pinChrome(chrome)
      const page = await chrome.context.newPage()
      await page.goto(server.url)
      const app = await readCommonTheme(page, new URL("src/index.css", web))
      await page.goto(`chrome-extension://${chrome.extensionId}/sidepanel.html`)
      const side = await readCommonTheme(page, new URL("src/screens/sidepanel/style.css", product))
      expect(side, "all common theme tokens and Tailwind mappings match the built app").toEqual(app)
    } finally {
      await chrome.close()
    }
  } finally {
    await server.close()
  }
}
