import { bundlePath, htmlPrefix, FrameBinding, frameBindingPath, frameReceiptLimit } from "@easter-review-desk/frame-messages/frame-messages"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { frameDocument } from "@easter-review-desk/hyper-transport/html/frame-document"
import { uploadBundle, script, secondPage, secondPagePreamble, styles } from "./bundle.ts"
import { withHtmlListeners } from "./listeners.ts"

const get = (url: URL, destination = "document") =>
  Effect.promise(() => fetch(url, { headers: { "sec-fetch-dest": destination } }))

const sampleBinding = {
  reviewId: "review", round: 1, path: "index.html", token: "a".repeat(32), proof: "b".repeat(64),
}

it.live("serves both documents of an uploaded ZIP with the sandbox header and local files on the HTML listener", () =>
  withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
    const stored = yield* uploadBundle(folder, desk)
    const path = bundlePath(stored.reviewId, stored.round, "index.html")
    const entry = new URL(path, html)
    expect(entry.origin).not.toBe(new URL(desk).origin)
    expect((yield* get(new URL(path, desk))).status, "Desk listener has no bundle route").toBe(404)
    for (const [member, source] of [["index.html", stored.html], ["details/second.html", secondPage]] as const) {
      for (const view of ["document", "iframe"]) {
        const url = new URL(member, entry)
        const response = yield* get(url, view)
        const label = `${view} ${member}`
        expect(response.status, label).toBe(200)
        expect(response.url, label).toBe(url.href)
        expect(response.headers.get("content-security-policy"), label).toBe("sandbox allow-scripts allow-same-site-none-cookies")
        expect(response.headers.get("content-type"), label).toMatch(/^text\/html\b/)
        expect(response.headers.get("vary"), label).toBe("Sec-Fetch-Dest")
        expect(response.headers.get("cache-control"), label).toBe("no-store")
        const content = yield* Effect.promise(() => response.text())
        if (view === "iframe") {
          const preamble = member === "index.html" ? "<!doctype html>" : secondPagePreamble
          expect(content.startsWith(`${preamble}<script data-desk-frame `), `${label} doctype before bootstrap`).toBe(true)
          expect(content, label).toContain("document.currentScript")
          expect(content.replace(/<script data-desk-frame [^>]+>[\s\S]+?<\/script>/, ""), label).toBe(source)
        } else {
          expect(content, label).toBe(source)
        }
      }
    }

    for (const [member, mime, bytes] of [
      ["style.css", "text/css", Buffer.from(styles)],
      ["app.js", "javascript", Buffer.from(script)],
      ["assets/fabric.png", "image/png", stored.image],
      ["assets/order%20notes.txt", "text/plain", Buffer.from("Ready to ship.")],
    ] as const) {
      const response = yield* get(new URL(member, entry), "iframe")
      expect(response.status, member).toBe(200)
      expect(response.headers.get("content-type"), member).toContain(mime)
      expect(Buffer.from(yield* Effect.promise(() => response.arrayBuffer())), member).toEqual(bytes)
    }
  })))

it("keeps the doctype ahead of the frame bootstrap after a leading comment containing >", () => {
  const preamble = "\uFEFF \n<!-- <html> -->\n<!-- second comment -->\n<!doctype html>"
  const source = `${preamble}<html lang="en"><title>Sample</title></html>`
  const bytes = frameDocument(new TextEncoder().encode(source), "http://127.0.0.1:7979", sampleBinding)
  const framed = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)
  expect(framed.slice(0, framed.indexOf("<script data-desk-frame "))).toBe(preamble)
})

it("puts the frame bootstrap before a script that an abruptly closed comment exposes", () => {
  for (const opener of ["<!-->", "<!--->"]) {
    const source = `${opener}<script>window.early = 1</script>--><!doctype html><p>page</p>`
    const framed = new TextDecoder().decode(frameDocument(new TextEncoder().encode(source), "http://127.0.0.1:7979", sampleBinding))
    expect(framed.indexOf("<script data-desk-frame "), opener).toBeLessThan(framed.indexOf("window.early"))
  }
})

it("puts the frame bootstrap after a doctype whose quoted PUBLIC or SYSTEM identifier contains a script", () => {
  for (const [keyword, quote] of [
    ["SYSTEM", '"'],
    ["SYSTEM", "'"],
    ["PUBLIC", '"'],
    ["PUBLIC", "'"],
  ] as const) {
    const doctype = `<!doctype html ${keyword} ${quote}x>`
    const source = `${doctype}<script>window.early = 1</script>${quote}>`
    const framed = new TextDecoder("utf-8", { ignoreBOM: true })
      .decode(frameDocument(new TextEncoder().encode(source), "http://127.0.0.1:7979", sampleBinding))
    const label = `${keyword} ${quote}`
    expect(framed.startsWith(`${doctype}<script data-desk-frame `), label).toBe(true)
    expect(framed.indexOf("<script data-desk-frame "), label).toBeLessThan(framed.indexOf("window.early"))
  }
})

it("keeps the frame bootstrap after the doctype when a bogus comment precedes it", () => {
  for (const bogus of ['<?xml version="1.0"?>', "<!x>", "</1>"]) {
    const preamble = `${bogus}\n<!doctype html>`
    const source = `${preamble}<script>window.early = 1</script>`
    const framed = new TextDecoder("utf-8", { ignoreBOM: true })
      .decode(frameDocument(new TextEncoder().encode(source), "http://127.0.0.1:7979", sampleBinding))
    expect(framed.startsWith(`${preamble}<script data-desk-frame `), bogus).toBe(true)
    expect(framed.indexOf("<script data-desk-frame "), bogus).toBeLessThan(framed.indexOf("window.early"))
  }
})

it.live("rejects invalid rounds and reads only members of the requested review and round", () =>
  withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
    const first = yield* uploadBundle(folder, desk, { probeReviewId: "seed-review" })
    const next = yield* uploadBundle(folder, desk, { reviewId: first.reviewId })
    expect(next.round).toBe(2)
    const root = `${htmlPrefix}${encodeURIComponent(first.reviewId)}`
    for (const [path, status] of [
      [`${root}/0/index.html`, 400],
      [`${root}/invalid/index.html`, 400],
      [`${root}/1e0/index.html`, 400],
      [`${root}/1.0/index.html`, 400],
      [`${root}/9007199254740992/index.html`, 400],
      [`${root}/9007199254740991/index.html`, 404],
      [`${root}/3/index.html`, 404],
      [`${root}/1/missing.html`, 404],
      [`${root}/1/%2e%2e%2findex.html`, 404],
      [bundlePath("missing-review", 1, "index.html"), 404],
    ] as const) {
      expect((yield* get(new URL(path, html))).status, path).toBe(status)
    }
    for (const stored of [first, next]) {
      const response = yield* get(new URL(`${root}/${String(stored.round)}/index.html`, html))
      expect(response.status).toBe(200)
      expect(yield* Effect.promise(() => response.text())).toBe(stored.html)
    }
  })))

it.live("verifies the frame signal for its resolved review, round and decoded package page", () =>
  withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
    const { reviewId, round } = yield* uploadBundle(folder, desk)
    const path = "details/second.html"
    const url = new URL(bundlePath(reviewId, round, path), html)
    const read = Effect.gen(function* () {
      const response = yield* get(url, "iframe")
      const content = yield* Effect.promise(() => response.text())
      expect(content).toContain(`data-desk-address="${encodeURIComponent(new URL(desk).origin)}"`)
      const receipt = /data-frame-binding="([^"]+)"/.exec(content)?.[1]
      if (!receipt) throw new Error("Missing frame receipt")
      return Schema.decodeUnknownSync(Schema.fromJsonString(FrameBinding))(decodeURIComponent(receipt))
    })
    const binding = yield* read
    const second = yield* read
    expect(binding).toMatchObject({ reviewId, round, path })
    expect(second.token).not.toBe(binding.token)

    const verifyBody = (body: string, origin = new URL(desk).origin) =>
      Effect.promise(() => fetch(new URL(frameBindingPath, html), {
        method: "POST", headers: { origin }, body,
      }))
    const verify = (claim: FrameBinding, origin = new URL(desk).origin) =>
      verifyBody(JSON.stringify(claim), origin)
    const verified = yield* verify(binding)
    expect(verified.status).toBe(204)
    expect(verified.headers.get("access-control-allow-origin")).toBe(new URL(desk).origin)
    expect(verified.headers.get("access-control-allow-credentials")).toBe("true")
    expect(verified.headers.get("vary")).toBe("Origin")
    expect(verified.headers.get("cache-control")).toBe("no-store")
    expect(yield* Effect.promise(() => verified.text())).toBe("")
    for (const origin of ["null", html, "https://foreign.example"]) {
      const refused = yield* verify(binding, origin)
      expect(refused.status, origin).toBe(403)
      expect(refused.headers.get("access-control-allow-origin"), origin).toBeNull()
    }
    const missing = yield* Effect.promise(() => fetch(new URL(frameBindingPath, html), {
      method: "POST", body: JSON.stringify(binding),
    }))
    expect(missing.status).toBe(403)
    expect(missing.headers.get("access-control-allow-origin")).toBeNull()
    for (const mismatch of [
      { path: "index.html" },
      { reviewId: "other-review" },
      { round: round + 1 },
      { token: second.token },
    ]) {
      const rejected = yield* verify({ ...binding, ...mismatch })
      const field = Object.keys(mismatch).join()
      expect(rejected.status, field).toBe(400)
      expect(rejected.headers.get("access-control-allow-origin"), field).toBe(new URL(desk).origin)
    }
    const body = JSON.stringify(binding)
    const padded = (length: number) => body + " ".repeat(length - body.length)
    expect((yield* verifyBody(padded(frameReceiptLimit))).status).toBe(204)
    const oversized = yield* verifyBody(padded(frameReceiptLimit + 1))
    expect(oversized.status).toBe(400)
    expect(oversized.headers.get("access-control-allow-origin")).toBe(new URL(desk).origin)
  })))
