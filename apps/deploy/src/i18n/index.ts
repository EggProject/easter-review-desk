import guides from "../../locales/guides.json" with { type: "json" }
import messages from "../../locales/messages.json" with { type: "json" }

export function guideText(key: keyof typeof guides, ...values: string[]): string {
  return guides[key].hu.replace(/\{(\d+)\}/g, (_, index: string) => values[Number(index)] ?? "")
}

// Only ! slots are nested installer messages. Never substitute into operator values.
const templates = [
  ...Object.entries(messages),
  ...Object.values(guides).map(({ hu, en }) => [hu, en] as const),
]
const translations = templates.map(([source, target]) => {
  const pattern = source.trimEnd().split(/\{\d+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.*?)")
  return { match: new RegExp(`^${pattern}$`), target: target.trimEnd() }
})

function english(line: string): string {
  for (const { match, target } of translations) {
    const values = match.exec(line)
    if (!values) continue
    return target.replace(/\{(\d+)(!?)\}/g, (_, index: string, nested: string) => {
      const value = values[Number(index) + 1] ?? ""
      return nested === "!" ? english(value) : value
    })
  }
  return line
}

// Keep the original spacing of prompts, numbered instructions and lists of configuration errors.
function formatLine(line: string): string {
  const prefix = /^(?:  (?:\d+\. (?!sor: ))?)?/.exec(line)?.[0] ?? ""
  const body = line.slice(prefix.length)
  const detail = /^([A-Z][A-Z0-9_]*|fájl|\d+\. sor|[a-z][\w.-]*): (.+)$/.exec(body)
  if (prefix === "  " && detail && !detail[2]?.startsWith("a NAS-on ")) {
    return prefix + english(detail[1] ?? "") + ": " + english(detail[2] ?? "")
  }
  const text = body.trimEnd()
  return prefix + english(text) + body.slice(text.length)
}

export function translate(text: string, language: "en" | "hu"): string {
  return language === "hu" ? text : text.split("\n").map(formatLine).join("\n")
}
