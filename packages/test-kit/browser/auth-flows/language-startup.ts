import { expect, type Page } from "@playwright/test"
import englishCommon from "@easter-review-desk/translation-catalogues/locales/en/common.json" with { type: "json" }
import englishWeb from "@easter-review-desk/translation-catalogues/locales/en/web.json" with { type: "json" }
import hungarianCommon from "@easter-review-desk/translation-catalogues/locales/hu/common.json" with { type: "json" }
import hungarianWeb from "@easter-review-desk/translation-catalogues/locales/hu/web.json" with { type: "json" }

function messages(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (!value || typeof value !== "object") throw new Error("Missing catalogue value")
  return Object.values(value).flatMap(messages)
}

const english = new Set(messages([englishCommon, englishWeb]))
const hungarianOnly = new Set(messages([hungarianCommon, hungarianWeb]).filter(text => !english.has(text)))

declare global {
  interface Window {
    languageStartup: {
      ready?: string
      texts: string[]
      attributes: string[]
      stop: () => void
    }
  }
}

// Installed before the parser. Include detached nodes and old values so that
// a synchronous replacement in the same mutation batch cannot hide a label.
export function recordLanguageStartup() {
  if (window !== top) return
  const texts: string[] = []
  const attributes: string[] = []
  function collect(node: Node) {
    if (node instanceof Text) texts.push(node.data)
    if (!(node instanceof Element) || node.matches("script, style")) return
    for (const attribute of node.attributes) attributes.push(attribute.value)
    for (const child of node.childNodes) collect(child)
  }
  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === "attributes" && change.target instanceof Element && change.attributeName) {
        if (change.oldValue !== null) attributes.push(change.oldValue)
        const current = change.target.getAttribute(change.attributeName)
        if (current !== null) attributes.push(current)
      } else if (change.type === "characterData") {
        if (change.oldValue !== null) texts.push(change.oldValue)
        collect(change.target)
      } else {
        for (const node of change.addedNodes) collect(node)
        for (const node of change.removedNodes) collect(node)
      }
    }
  })
  window.languageStartup = { texts, attributes, stop: () => { observer.disconnect() } }
  document.addEventListener("app-ready", () => {
    window.languageStartup.ready = document.documentElement.lang
  }, { capture: true, once: true })
  observer.observe(document, {
    subtree: true, childList: true, characterData: true, characterDataOldValue: true,
    attributes: true, attributeOldValue: true,
  })
}

export async function expectEnglishStartup(page: Page) {
  const values = await page.evaluate(() => {
    const { texts, attributes, ready, stop } = window.languageStartup
    stop()
    return { texts, attributes, ready }
  })
  expect(values.ready).toBe("en")
  expect(values.texts).toContain("Language")
  expect(values.attributes).toContain("combobox")
  expect(hungarianOnly.has("Nyelv")).toBe(true)
  for (const entries of [values.texts, values.attributes]) {
    expect(entries.filter(entry => hungarianOnly.has(entry.trim()))).toEqual([])
  }
}
