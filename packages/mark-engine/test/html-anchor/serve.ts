import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { MARK_TEXT_LIMIT } from "@easter-review-desk/extension-messages/mark-limits"
import { markConfig } from "@easter-review-desk/mark-target/config"
import { record } from "@easter-review-desk/mark-drawing/config"
import { anchorCore } from "@easter-review-desk/mark-anchor/anchor"
import { frameMarks, incoming, rect } from "@easter-review-desk/mark-target/frame-marks"
import { pageMarks } from "@easter-review-desk/mark-target/page-marks"
import { markAnchors } from "@easter-review-desk/mark-anchor/mark-anchor"
import { createMarkLayer } from "@easter-review-desk/mark-drawing/mark-drawing"
import { draggedRect, targetAt } from "@easter-review-desk/mark-target/mark-target"
import { afterPresentation } from "@easter-review-desk/mark-drawing/presented"
import { isColor, palette } from "@easter-review-desk/mark-drawing/palette"

const folder = dirname(fileURLToPath(import.meta.url))
const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
  byte.toString(16).padStart(2, "0")
).join("")

function framedDocument(page: string, origin: string): string {
  const script = `(function() {
    document.currentScript.remove();
    const markConfig = ${JSON.stringify(markConfig)};
    const MARK_TEXT_LIMIT = ${JSON.stringify(MARK_TEXT_LIMIT)};
    const palette = ${JSON.stringify(palette)};
    const isColor = ${isColor.toString()};
    const record = ${record.toString()};
    const rect = ${rect.toString()};
    const incoming = ${incoming.toString()};
    const afterPresentation = ${afterPresentation.toString()};
    const geometry = markConfig.geometry;
    const markAnchors = ${markAnchors.toString()};
    const createMarkLayer = ${createMarkLayer.toString()};
    const draggedRect = ${draggedRect.toString()};
    const targetAt = ${targetAt.toString()};
    const pageMarks = ${pageMarks.toString()};
    (${frameMarks.toString()})((${anchorCore.toString()})(), ${JSON.stringify(token)}, ${JSON.stringify(origin)});
  })();`
  const escaped = script
    .replace(/<\/(script)/gi, "<\\/$1")
    .replace(/<!--/g, "<\\!--")
  const prefix = /^(?:﻿)?(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(page)
  const index = prefix ? prefix[0].length : 0
  return page.slice(0, index) + `<script>${escaped}</script>` + page.slice(index)
}

export function renderPage(): string {
  return readFileSync(join(folder, "page.html"), "utf8")
    .replaceAll("__SCROLL_OFFSET_PX__", String(markConfig.test.scrollOffsetPx))
}

function serve(page: string) {
  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/keret") {
      response.statusCode = 404
      response.end()
      return
    }
    if (request.headers.host === undefined) {
      response.statusCode = 400
      response.end()
      return
    }
    response.setHeader("content-type", "text/html; charset=utf-8")
    response.end(framedDocument(page, `http://${request.headers.host}`))
  })
  server.listen(0, "127.0.0.1", () => {
    const address = server.address()
    if (address === null || typeof address === "string") {
      throw new Error("no listening port")
    }
    console.log(JSON.stringify({ url: `http://127.0.0.1:${String(address.port)}`, token }))
  })
}

if (import.meta.main) {
  const page = renderPage()
  if (process.argv[2] === "--render") process.stdout.write(page)
  else serve(page)
}
