import { fileURLToPath } from "node:url"
import type { FrameBinding } from "@easter-review-desk-mcp/contract/frame/messages"

const { outputs: [bootstrap] } = await Bun.build({
  entrypoints: [fileURLToPath(new URL("frame-bootstrap.ts", import.meta.url))],
  target: "browser",
  format: "iife",
})
if (bootstrap === undefined) throw new Error("Missing browser frame bootstrap")
const script = (await bootstrap.text())
  .replace(/<\/(script)/gi, "<\\/$1")
  .replace(/<!--/g, "<\\!--")
const decoder = new TextDecoder("utf-8", { ignoreBOM: true })
const encoder = new TextEncoder()
// Comments follow the HTML tokenizer: `<!-->` and `<!--->` close at once, any other comment at its first `-->` or `--!>`.
// Bogus comments (`<?...>`, `<!` other than a comment or DOCTYPE, `</` without an ASCII letter) precede the doctype without changing the rendering mode, and every DOCTYPE state, quoted PUBLIC and SYSTEM identifiers included, ends the token at its first `>`.
const doctype = /^(?:\uFEFF)?(?:[\t\n\f\r ]|<!--(?:>|->|(?!>|->)(?:(?!-->|--!>)[\s\S])*(?:-->|--!>))|<\?[^>]*>|<!(?!--|doctype)[^>]*>|<\/>|<\/[^A-Za-z>][^>]*>)*<!doctype[^>]*>/i

export function frameDocument(
  body: Uint8Array,
  deskOrigin: string,
  binding: FrameBinding,
): Uint8Array {
  const receipt = encodeURIComponent(JSON.stringify(binding))
  const address = encodeURIComponent(deskOrigin)
  const element = `<script data-desk-frame data-frame-signal="${binding.token}" data-frame-binding="${receipt}" data-desk-address="${address}">${script}</script>`
  const html = decoder.decode(body)
  // Keep the submitted document's rendering mode and run before its first executable node.
  const prefix = doctype.exec(html)?.[0] ?? (html.startsWith("\uFEFF") ? "\uFEFF" : "")
  return encoder.encode(prefix + element + html.slice(prefix.length))
}
