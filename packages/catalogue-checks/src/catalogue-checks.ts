import { Predicate } from "effect"

export function catalogue(namespace: string, value: unknown) {
  const entries = new Map<string, string>()
  function visit(key: string, text: unknown) {
    if (Predicate.isObject(text)) {
      for (const [part, child] of Object.entries(text)) {
        visit(key ? key + "." + part : part, child)
      }
      return
    }
    const path = namespace + ":" + key
    if (!key || typeof text !== "string" || !text.trim()) throw new Error("Empty or invalid value at " + path)
    if (entries.has(path)) throw new Error("Duplicate key " + path)
    entries.set(path, text)
  }
  visit("", value)
  return entries
}

function placeholders(value: string) {
  const names: string[] = []
  for (const [placeholder] of value.matchAll(/\{\{[^{}]+\}\}/gu)) {
    const field = placeholder.slice(2, -2).split(",", 1)[0]?.trim() ?? ""
    const name = field.startsWith("-") ? field.slice(1).trimStart() : field
    if (name) names.push(name)
  }
  return names.sort().join(",")
}

export function compareCatalogues(
  source: ReadonlyMap<string, string>,
  translation: ReadonlyMap<string, string>,
  identical: ReadonlySet<string>,
) {
  for (const [key, original] of source) {
    const text = translation.get(key)
    if (text === undefined) throw new Error("Missing translation for " + key)
    if (text === original && !identical.has(key)) throw new Error("Identical translation for " + key)
    if (placeholders(text) !== placeholders(original)) throw new Error("Different placeholders for " + key)
  }
  for (const key of translation.keys()) {
    if (!source.has(key)) throw new Error("Unexpected translation for " + key)
  }
}
