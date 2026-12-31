import { Parser } from "htmlparser2"

export function entryModule(html: string, start: string) {
  let source: string | undefined
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name !== "script" || attributes.type !== "module" || !attributes.src) return
      if (source) throw new Error("Expected one main module in " + start)
      source = attributes.src
    },
  })
  parser.end(html)
  if (!source) throw new Error("Expected one main module in " + start)
  return new URL(source, start).href
}
