// The theme plugin synthesizes this sheet from the registry of each revision.
export const themeList = "@easter-review-desk/theme/themes.css"
export const themeRegistry = "packages/theme/config.json"

// Keep package imports distinct from relative asset URLs. An installed plugin
// contributes no tracked paths. Query strings and fragments name the same file.
export function styleImports(text: string): string[] {
  const local = new Set<string>()
  // Match whole comments and unrelated strings so a quoted glob cannot
  // open a comment and a literal url() in generated content stays text.
  const references = /@(?:import|plugin)\s+(["'])([^"']+)\1|url\(\s*(["']?)([^)"']+)\3\s*\)|\/\*[^]*?(?:\*\/|$)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/giu
  for (const [, , name, , address] of text.matchAll(references)) {
    const path = (name ?? address ?? "").trim().replace(/[?#].*$/u, "")
    if (!path || path.startsWith("/") || /^[a-z][a-z0-9+.-]*:/iu.test(path)) continue
    if (path.startsWith(".") || path.startsWith("@easter-review-desk/")) local.add(path)
    else if (address) local.add("./" + path)
  }
  return [...local]
}
