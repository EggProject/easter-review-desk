// The theme plugin synthesizes this sheet from the registry of each revision.
export const themeList = "@easter-review-desk/theme-styles/themes.css"
export const themeRegistry = "packages/theme-registry/config.json"

function afterComment(text: string, start: number) {
  const end = text.indexOf("*/", start + 2)
  return end < 0 ? text.length : end + 2
}

function referenceStart(text: string, start: number) {
  let position = start
  while (position < text.length) {
    if (/\s/u.test(text.charAt(position))) position++
    else if (text.startsWith("/*", position)) position = afterComment(text, position)
    else break
  }
  return position
}

function referenceEnd(text: string, start: number, delimiter: string) {
  for (let position = start; position < text.length; position++) {
    if (text[position] === delimiter) return position
    if (text[position] === "\\") position++
  }
  return text.length
}

// A quoted import can name a sibling file or an installed package. The
// caller checks the importing revision before falling back to package lookup.
export function styleImports(text: string, localFile: (path: string) => boolean): string[] {
  const inputs = new Set<string>()
  // Consume each comment, string and URL once. Quoted URLs can contain parentheses.
  const tokens = /\/\*|["']|@import\b|@plugin\b|\burl\(/giu
  for (let match = tokens.exec(text); match; match = tokens.exec(text)) {
    const token = match[0].toLowerCase()
    if (token === "/*") {
      tokens.lastIndex = afterComment(text, match.index)
      continue
    }
    if (token === '"' || token === "'") {
      tokens.lastIndex = referenceEnd(text, tokens.lastIndex, token) + 1
      continue
    }
    tokens.lastIndex = referenceStart(text, tokens.lastIndex)
    const first = text.charAt(tokens.lastIndex)
    const quoted = first === '"' || first === "'"
    if (!quoted && token !== "url(") continue
    const start = quoted ? tokens.lastIndex + 1 : tokens.lastIndex
    const end = referenceEnd(text, start, quoted ? first : ")")
    if (end === text.length) break
    tokens.lastIndex = end + 1
    const path = text.slice(start, end).trim().split(/[?#]/u, 1)[0]
    if (!path || path.startsWith("/") || /^[a-z][a-z0-9+.-]*:/iu.test(path)) continue
    const relative = token === "url(" || (token === "@import" && localFile(path))
    inputs.add(relative && !path.startsWith(".") && !path.startsWith("@/") && !path.startsWith("@easter-review-desk/")
      ? "./" + path : path)
  }
  return [...inputs]
}
