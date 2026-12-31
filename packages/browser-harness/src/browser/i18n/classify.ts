interface ClassifierInput {
  messages: readonly string[]
  fixtures: readonly string[]
  patterns: readonly string[]
  formatted: readonly string[]
}

// Playwright's text locators also remove zero-width spaces and soft hyphens.
function normalize(text: string): string {
  return text.replace(/[\u200b\u00ad]/gu, "").trim().replace(/\s+/gu, " ")
}

export function classifier(input: ClassifierInput): (text: string) => boolean {
  const values = new Set([...input.fixtures, ...input.formatted].map(normalize))
  const patterns = input.patterns.map(source => new RegExp("^(?:" + source + ")$", "u"))
  const templates: string[][] = []
  // One separator opens the attributes. Each quoted value consumes its own delimiter.
  const tag = /<\/?(?:[a-z][\w.-]*|\d+)(?:\/|\s(?:[^<>"']|"[^"<]*"|'[^'<]*')*)?>/iu
  for (const message of input.messages) {
    for (const segment of message.split(tag)) {
      const text = normalize(segment)
      const parts = text.split(/\{\{[^{}]+\}\}/u)
      // A template must consume a letter of its own. Nested translated
      // arguments are therefore always shorter than the enclosing message.
      if (!/\p{L}/u.test(parts.join(""))) continue
      if (parts.length === 1) values.add(text)
      else templates.push(parts)
    }
  }

  const results = new Map<string, boolean>()
  function matches(text: string): boolean {
    if (!text || text !== text.trim()) return false
    if (values.has(text)) return true
    const previous = results.get(text)
    if (previous !== undefined) return previous
    const accepted = patterns.some(pattern => pattern.test(text)) || templates.some(parts => {
      const first = parts[0] ?? ""
      return text.startsWith(first) && fill(text, parts, 1, first.length)
    })
    results.set(text, accepted)
    return accepted
  }

  // A fixture may itself contain the delimiter. Check every possible boundary
  // and accept only a complete partition into known values and literal text.
  function fill(text: string, parts: string[], index: number, start: number): boolean {
    const next = parts[index]
    if (next === undefined) return false
    if (index === parts.length - 1) {
      return text.endsWith(next) && matches(text.slice(start, text.length - next.length))
    }
    for (let end = text.indexOf(next, start + 1); end > start && end < text.length; end = text.indexOf(next, end + 1)) {
      if (matches(text.slice(start, end)) && fill(text, parts, index + 1, end + next.length)) return true
    }
    return false
  }

  return text => {
    const normalized = normalize(text)
    return normalized === "" || matches(normalized)
  }
}
