// The theme plugin synthesizes this sheet from the registry of each revision.
export const themeList = "@easter-review-desk/theme-styles/themes.css"
export const themeRegistry = "packages/theme-registry/config.json"

// A quoted import can name a sibling file or an installed package. The
// caller checks the importing revision before falling back to package lookup.
export function styleImports(text: string, localFile: (path: string) => boolean): string[] {
  const inputs = new Set<string>()
  // Consume comments and whole strings, including unrelated quoted globs.
  // Quoted URLs can contain parentheses, unlike unquoted URLs.
  const references = /\/\*[^]*?(?:\*\/|$)|(?:(@import|@plugin|url\()\s*)?("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|url\(\s*([^)"']+)\s*\)/giu
  for (const [, token, quoted, address] of text.matchAll(references)) {
    const path = (token && quoted ? quoted.slice(1, -1) : address ?? "").trim().replace(/[?#].*$/u, "")
    if (!path || path.startsWith("/") || /^[a-z][a-z0-9+.-]*:/iu.test(path)) continue
    const relative = address !== undefined || token?.toLowerCase() === "url(" ||
      (token?.toLowerCase() === "@import" && localFile(path))
    inputs.add(relative && !path.startsWith(".") && !path.startsWith("@/") && !path.startsWith("@easter-review-desk/")
      ? "./" + path : path)
  }
  return [...inputs]
}
