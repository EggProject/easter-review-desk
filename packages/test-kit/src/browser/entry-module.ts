export function entryModule(html: string, start: string) {
  const sources = [...html.matchAll(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/g)]
  const source = sources[0]?.[1]
  if (!source || sources.length !== 1) throw new Error("Expected one main module in " + start)
  return new URL(source, start).href
}
