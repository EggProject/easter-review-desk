import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"

const product = new URL("../../../../apps/extension/", import.meta.url)
const web = new URL("../../../../apps/web/", import.meta.url)

function stripClientDirective(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*["']?use client["']?;?\s*$/.test(line))
    .join("\n")
    .trim()
}

interface ComponentImport {
  name: string
  file: URL
}

async function panelComponents(): Promise<ComponentImport[]> {
  const panel = await readFile(new URL("src/screens/sidepanel/panel.tsx", product), "utf8")
  const targetSelect = await readFile(
    new URL("src/screens/sidepanel/target-select.tsx", product),
    "utf8",
  )
  const feedback = await readFile(new URL("src/screens/sidepanel/submit-feedback.tsx", product), "utf8")
  const pattern = /from\s+["']@\/components\/ui\/([^"']+)["']/g
  const found = new Map<string, URL>()
  const pending = [panel, targetSelect, feedback]
  for (const text of pending) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1]
      if (name === undefined || found.has(name)) continue
      const file = new URL(`src/components/ui/${name}.tsx`, product)
      found.set(name, file)
      pending.push(await readFile(file, "utf8"))
    }
  }
  if (found.size === 0) throw new Error("the panel imports no shadcn component")
  return [...found].map(([name, file]) => ({ name, file }))
}

function block(css: string, header: RegExp): Map<string, string> {
  const match = header.exec(css)
  if (!match?.[1]) throw new Error(`missing CSS block ${String(header)}`)
  const tokens = new Map<string, string>()
  for (const entry of match[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    const name = entry[1]
    const value = entry[2]?.trim()
    if (name !== undefined && value !== undefined) tokens.set(name, value)
  }
  return tokens
}

test("the panel uses the accepted shadcn components, Tailwind classes and common theme tokens of the webapp", async () => {
  const components = await panelComponents()
  const names = new Set(components.map((component) => component.name))
  for (const required of ["scroll-area", "textarea", "field", "select", "button", "separator", "alert"]) {
    expect(names.has(required), `the panel imports the ${required} component`).toBe(true)
  }
  for (const component of components) {
    const extensionText = stripClientDirective(await readFile(component.file, "utf8"))
    const webText = stripClientDirective(
      await readFile(new URL(`src/components/ui/${component.name}.tsx`, web), "utf8"),
    )
    if (component.name === "select" || component.name === "alert") {
      const styles = extensionText.match(/"[^"\n]{20,}"/g)?.filter((literal) => literal.includes(" ")) ?? []
      expect(styles.length, `${component.name} has shared style literals`).toBeGreaterThan(0)
      expect(styles.filter((literal) => !webText.includes(literal)), `${component.name} matches the webapp styles`)
        .toEqual([])
    } else {
      expect(extensionText, `${component.name} matches the webapp source`).toBe(webText)
    }
  }

  const panel = await readFile(new URL("src/screens/sidepanel/panel.tsx", product), "utf8")
  const rawColor =
    /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d+)?(?:\/\d+)?\b/
  expect(panel, "no raw colour utility in the panel").not.toMatch(rawColor)
  expect(panel).toContain("var(--mark-${item.color})")

  const panelCss = await readFile(new URL("src/screens/sidepanel/style.css", product), "utf8")
  const webCss = await readFile(new URL("src/index.css", web), "utf8")
  const panelRoot = block(panelCss, /\n:root\s*\{([^}]*)\}/)
  const webRoot = block(webCss, /\n:root\s*\{([^}]*)\}/)
  const panelTheme = block(panelCss, /@theme inline\s*\{([^}]*)\}/)
  const webTheme = block(webCss, /@theme inline\s*\{([^}]*)\}/)

  for (const [name, value] of panelRoot) {
    expect(webRoot.get(name), `common theme token --${name}`).toBe(value)
  }
  for (const [name, value] of panelTheme) {
    expect(webTheme.get(name), `common theme token mapping --${name}`).toBe(value)
  }
  for (const required of [
    "background",
    "foreground",
    "card",
    "card-foreground",
    "primary",
    "primary-foreground",
    "muted",
    "muted-foreground",
    "border",
    "input",
    "ring",
    "destructive",
    "mark-blue",
  ]) {
    expect(panelTheme.get(`color-${required}`), `--color-${required} is defined`).toBe(`var(--${required})`)
    expect(panelRoot.get(required), `--${required} has a value`).toBeDefined()
  }
  expect(panelRoot.get("mark-blue")).toBe(webRoot.get("mark-blue"))
})
