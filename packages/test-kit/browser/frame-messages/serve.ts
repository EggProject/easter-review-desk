import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"
import { Review } from "@easter-review-desk-mcp/contract/domain/review"
import { picture } from "../../../../apps/server/test/reviews/intake/assets.ts"
import { member, withArchiveFolder } from "../../../../apps/server/test/uploads/archive/fixtures.ts"
import { writeZip } from "../../../../apps/server/test/uploads/archive/zip-writer.ts"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "../html-viewer/fixture-source.ts"
import { fixtureView } from "./fixture-view.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "frame-messages-fixture-"))

let deskServer: ReturnType<typeof Bun.serve> | undefined
let htmlService: StartedService | undefined
let shutdown: Promise<void> | undefined

function stop() {
  shutdown ??= Promise.all([deskServer?.stop(true), htmlService?.stop()]).then(() => undefined)
  return shutdown
}
function exit() {
  void stop().finally(() => process.exit(0))
}
process.on("exit", () => {
  rmSync(tmpRoot, { recursive: true, force: true })
})
process.on("SIGTERM", exit)
process.on("SIGINT", exit)

function documentHtml(title: string, navigation = "") {
  return `<!doctype html><html lang="hu"><meta charset="utf-8"><title>${title}</title>
  <style>body{font:16px system-ui;margin:24px;color:#192437;background:#fff}
  #scroller{height:180px;overflow:auto;border:1px solid #e1e6eb;padding:16px}
  #target{padding:24px;background:#edf1f6} #spacer{height:420px}</style>
  <h1>${title}</h1><p>${navigation}</p>
  <div id="scroller"><div id="target" tabindex="-1">${title} jelölése</div><div id="spacer"></div></div>
  <script>
    // On history restore Chrome can redraw before Playwright reattaches to the child document.
    const replace = ShadowRoot.prototype.replaceChildren;
    ShadowRoot.prototype.replaceChildren = function (...nodes) {
      replace.apply(this, nodes);
      if (this.host.localName !== "desk-marks-layer") return;
      ShadowRoot.prototype.replaceChildren = replace;
      new MutationObserver(() => {
        const reply = document.documentElement.dataset.replySignal;
        const numbers = Array.from(this.querySelectorAll("span"), badge => badge.textContent);
        parent.postMessage({ desk: "fixture-mark-numbers", reply, numbers }, "*");
      }).observe(this, { childList: true });
    };
    window.addEventListener("message", (event) => {
      const { data } = event;
      if (event.source === parent && typeof data === "object" && data !== null &&
          data.desk === "marks" && typeof data.token === "string") {
        document.documentElement.dataset.replySignal = data.token;
      }
    });
  </script></html>`
}

async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

const isHtmlServiceLine = Schema.is(Schema.Struct({
  desk: Schema.String,
  entry: Schema.String,
}))
const isUploadResult = Schema.is(Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Number,
}))

try {
  htmlService = await startService("apps/server/test/html/serve.ts")
  if (!isHtmlServiceLine(htmlService.line)) {
    throw new Error(`Unexpected HTML service line: ${JSON.stringify(htmlService.line)}`)
  }
  const desk = htmlService.line.desk
  const htmlOrigin = new URL(htmlService.line.entry).origin

  const outDir = await writeFixtureProject(tmpRoot, webFolder)
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureView(htmlOrigin))
  execFileSync(process.execPath, [
    join(webFolder, "node_modules/vite/bin/vite.js"), "build", "--config",
    join(tmpRoot, "vite.config.mts"), "--outDir", outDir, "--emptyOutDir",
  ], { cwd: webFolder, stdio: ["ignore", "ignore", 2] })

  const original = (await Effect.runPromise(picture(18, 123))).toString("base64")
  const location = { x: 0.1, y: 0.1, w: 0.75, h: 0.7 }
  const marker = {
    ...location, author: "agent", width: 390, anchor: { selector: "#target", text: "Eredeti elemszöveg" },
  } as const
  const meta = {
    sessionId: "review-session", title: "Kosár áttekintése", question: "Does the card fit?",
    issueKey: "SHOP-101", page: "Product card", tags: ["layout"], kind: "html",
    html: { flavor: "mockup", widths: [390, 550], states: [
      { folder: "old", entry: "index.html", label: "Régi állapot" },
      { folder: "new", entry: "index.html", label: "Új állapot" },
    ] },
    markers: [
      { ...marker, n: 1, sideId: "a", htmlPage: "old/index.html", note: "Régi kosár", color: "red" },
      { ...marker, n: 2, sideId: "b", htmlPage: "new/index.html", note: "Új kosár", color: "blue",
        picture: { ...location, width: 18, height: 24, src: `data:image/png;base64,${original}` } },
      { ...marker, n: 3, sideId: "a", htmlPage: "old/details.html", note: "Kosár részletei", color: "green" },
    ],
  }
  const members = [
    member("old/index.html", Buffer.from(documentHtml("Régi kosár", '<a href="details.html">Részletek</a>'))),
    member("old/details.html", Buffer.from(documentHtml("Régi részletek", '<button onclick="history.back()">Vissza a kosárba</button>'))),
    member("new/index.html", Buffer.from(documentHtml("Új kosár"))),
  ]
  const zipBytes = await Effect.runPromise(withArchiveFolder(({ zip }) => Effect.gen(function* () {
    yield* writeZip(zip, members)
    return yield* Effect.promise(() => Bun.file(zip).arrayBuffer())
  })))
  const upload = (reviewId?: string) => {
    const body = new FormData()
    body.set("meta", JSON.stringify({ ...meta, reviewId }))
    body.append("file", new Blob([zipBytes], { type: "application/zip" }), "cart.zip")
    return fetch(new URL("/api/reviews/", desk), {
      method: "POST",
      headers: { "x-review-desk": "1" },
      body,
    })
  }
  const uploadResponse = await upload()
  const uploadResult: unknown = await uploadResponse.json()
  if (!uploadResponse.ok || !isUploadResult(uploadResult)) {
    throw new Error(`Failed HTML upload: ${String(uploadResponse.status)} ${JSON.stringify(uploadResult)}`)
  }
  const { reviewId } = uploadResult
  const decodeReview = Schema.decodeUnknownSync(Review)
  async function readReview(id: string) {
    const response = await fetch(new URL(`/api/reviews/${encodeURIComponent(id)}`, desk))
    if (!response.ok) throw new Error("Missing uploaded review snapshot")
    return decodeReview(await response.json())
  }
  const initialReview = await readReview(reviewId)
  const snapshot = { reviews: [initialReview], decisions: [], submissions: [], sessions: [], issues: [] }

  const index = Bun.file(join(outDir, "index.html"))
  deskServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    routes: {
      "/": { GET: () => new Response(index) },
      "/review": { POST: async () => {
        const response = await upload()
        if (response.ok) {
          const result: unknown = await response.clone().json()
          if (!isUploadResult(result)) throw new Error("Invalid HTML upload result")
          snapshot.reviews.push(await readReview(result.reviewId))
        }
        return response
      } },
      "/round": { POST: () => upload(reviewId) },
      "/decide": { POST: () => {
        snapshot.reviews[0] = { ...initialReview, status: "decided" }
        return new Response(null, { status: 204 })
      } },
      "/api/events": {
        GET: () => {
          const event = `event: message\ndata: ${JSON.stringify({ kind: "snapshot", state: snapshot })}\n\n`
          return new Response(event, { headers: { "content-type": "text/event-stream" } })
        },
      },
      ...(await fileRoutes(join(outDir, "assets"), "/assets")),
    },
    fetch: () => new Response(null, { status: 404 }),
  })
  console.log(JSON.stringify({
    desk, viewer: deskServer.url.origin, htmlOrigin, reviewId, original,
  }))
} catch (error) {
  await stop()
  throw error
}
