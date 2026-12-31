import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { file, type UploadFile } from "@easter-review-desk/test-fixtures/browser/app-routes/api"

const encoder = new TextEncoder()
const page = `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>Kosár</title><link rel="stylesheet" href="style.css">
<body><h1>Kosár</h1><button id="checkout" type="button">Tovább a fizetéshez</button><p id="total">Összesen: 4 990 Ft</p>
<img alt="Jel" src="mark.svg"><script src="read.js"></script></body></html>`
const style = "body { font: 1rem/1.5 system-ui, sans-serif; margin: 32px } #checkout { padding: 12px 20px }"

export const option = { id: "ok", label: "Rendben van", description: "Elfogadjuk ebben a formában.", recommended: true }

// A page and its stylesheet, so the upload travels as the ZIP an agent sends.
export const htmlReview: { readonly meta: UploadMeta; readonly files: readonly UploadFile[] } = {
  meta: {
    sessionId: "s-docker-deploy",
    title: "HTML: kosár a Dockerből",
    question: "Maradhat így a fizetés gombja?",
    kind: "html",
    issueKey: "DOCKER-1",
    page: "Kosár",
    tags: ["docker"],
    html: { flavor: "mockup", widths: [1280], states: [{ label: "Új", folder: "cart", entry: "index.html" }] },
    options: [option],
  },
  files: [
    file("cart/index.html", encoder.encode(page), "text/html"),
    file("cart/mark.svg", encoder.encode('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><circle r="5" cx="6" cy="6"/></svg>'), "image/svg+xml"),
    file("cart/read.js", encoder.encode(`
      try { document.body.dataset.cookies = document.cookie }
      catch { document.body.dataset.cookies = "blocked" }
    `), "text/javascript"),
    file("cart/style.css", encoder.encode(style), "text/css"),
  ],
}

export const markNote = "A fizetés gombja legyen nagyobb."
export const decisionNote = "Rendben, a Dockerből futó szerveren döntve."
