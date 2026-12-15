import { execFileSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Cause, Effect, Exit, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { htmlRoutes } from "../../../../apps/server/src/http/html/routes.ts"
import { member, picture, zipFile } from "../../../../apps/server/test/reviews/intake/assets.ts"
import { intakeServer } from "../../../../apps/server/test/reviews/intake/http.ts"
import { base, form, upload } from "../../../../apps/server/test/reviews/intake/requests.ts"
import { inIntakeStore } from "../../../../apps/server/test/reviews/intake/store.ts"
import { writeFixtureProject } from "../html-viewer/fixture-source.ts"
import { fixtureView } from "./fixture-view.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))

function documentHtml(title: string, navigation = "") {
  return `<!doctype html><html lang="hu"><meta charset="utf-8"><title>${title}</title>
  <style>body{font:16px system-ui;margin:24px;color:#192437;background:#fff}
  #scroller{height:180px;overflow:auto;border:1px solid #e1e6eb;padding:16px}
  #target{padding:24px;background:#edf1f6} #spacer{height:420px}</style>
  <h1>${title}</h1><p>${navigation}</p>
  <div id="scroller"><div id="target" tabindex="-1">${title} jelölése</div><div id="spacer"></div></div>
  <script>
    window.addEventListener("message", (event) => {
      if (event.source === parent && event.data?.desk === "marks") {
        document.documentElement.dataset.replySignal = event.data.token;
      }
    });
  </script></html>`
}

const stop = new AbortController()
process.once("SIGTERM", () => { stop.abort() })
process.once("SIGINT", () => { stop.abort() })

const exit = await Effect.runPromiseExit(inIntakeStore((folder) =>
  HttpServer.addressFormattedWith((desk) => Effect.gen(function* () {
  const root = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(join(tmpdir(), "frame-messages-"))),
    (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
  )
  const outDir = yield* Effect.promise(() => writeFixtureProject(root, webFolder))
  let event = ""
  let secondGate: Promise<void> | undefined
  let releaseSecond: (() => void) | undefined
  const viewer = yield* Effect.acquireRelease(Effect.sync(() => Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    routes: {
      "/": { GET: () => new Response(Bun.file(join(outDir, "index.html"))) },
      "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      "/api/events": { GET: () => new Response(event, { headers: { "content-type": "text/event-stream" } }) },
      "/fixture/second": {
        POST: () => {
          secondGate = new Promise((resolve) => { releaseSecond = resolve })
          return new Response(null, { status: 204 })
        },
        DELETE: () => {
          releaseSecond?.()
          secondGate = undefined
          return new Response(null, { status: 204 })
        },
      },
    },
    fetch(request) {
      const { pathname, search } = new URL(request.url)
      if (pathname.startsWith("/assets/") && !pathname.slice(8).includes("/")) {
        return new Response(Bun.file(join(outDir, pathname)))
      }
      if (pathname.startsWith("/api/")) return fetch(new Request(new URL(pathname + search, desk), request))
      return new Response(null, { status: 404 })
    },
  })), (server) => Effect.promise(() => server.stop(true)))

  const dependencies = yield* Effect.context<FileSystem.FileSystem | SqlClient.SqlClient>()
  const htmlHandler = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(
    htmlRoutes(folder, viewer.url).pipe(Layer.provideMerge(
      Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(dependencies)),
    )), { disableLogger: true },
  )), (handler) => Effect.promise(handler.dispose))
  yield* Effect.promise(htmlHandler.ready)
  const html = yield* Effect.acquireRelease(Effect.sync(() => Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (request.headers.get("sec-fetch-dest") === "iframe" && new URL(request.url).pathname.endsWith("/new/index.html")) {
        await secondGate
      }
      return htmlHandler.handler(request)
    },
  })), (server) => Effect.promise(() => {
    releaseSecond?.()
    return server.stop(true)
  }))

  yield* Effect.promise(() => writeFile(join(root, "fixture-app.tsx"), fixtureView(html.url.origin)))
  yield* Effect.sync(() => execFileSync(process.execPath, [
    join(webFolder, "node_modules/vite/bin/vite.js"), "build", "--config",
    join(root, "vite.config.mts"), "--outDir", outDir, "--emptyOutDir",
  ], { cwd: webFolder, stdio: ["ignore", "ignore", 2] }))

  const original = (yield* picture(18, 123)).toString("base64")
  const location = { x: 0.1, y: 0.1, w: 0.75, h: 0.7 }
  const marker = {
    ...location, author: "agent", width: 390, anchor: { selector: "#target", text: "Eredeti elemszöveg" },
  } as const
  const meta = {
    ...base, title: "Kosár áttekintése", kind: "html",
    html: { flavor: "mockup", widths: [390, 550], states: [
      { folder: "old", entry: "index.html", label: "Régi állapot" },
      { folder: "new", entry: "index.html", label: "Új állapot" },
    ] },
    markers: [
      { ...marker, sideId: "a", htmlPage: "old/index.html", note: "Régi kosár", color: "red" },
      { ...marker, sideId: "b", htmlPage: "new/index.html", note: "Új kosár", color: "blue",
        picture: { ...location, width: 18, height: 24, src: `data:image/png;base64,${original}` } },
      { ...marker, sideId: "a", htmlPage: "old/details.html", note: "Kosár részletei", color: "green" },
    ],
  }
  const zip = yield* zipFile(root, [
    member("old/index.html", Buffer.from(documentHtml("Régi kosár", '<a href="details.html">Részletek</a>'))),
    member("old/details.html", Buffer.from(documentHtml("Régi részletek", '<button onclick="history.back()">Vissza a kosárba</button>'))),
    member("new/index.html", Buffer.from(documentHtml("Új kosár"))),
  ])
  const { reviewId } = yield* upload(
    (path, init) => Effect.promise(() => fetch(new URL(path, desk), init)),
    form(meta, ["cart.zip", zip]), "HTML fixture",
  )
  const review = yield* Effect.promise(async () => {
    const snapshot = await fetch(new URL(`/api/reviews/${reviewId}`, desk))
    if (!snapshot.ok) throw new Error("Missing uploaded review snapshot")
    const value: unknown = await snapshot.json()
    return value
  })
  const snapshot = { reviews: [review], decisions: [], submissions: [], sessions: [], issues: [] }
  event = `event: message\ndata: ${JSON.stringify({ kind: "snapshot", state: snapshot })}\n\n`
  console.log(JSON.stringify({ desk, viewer: viewer.url.origin, htmlOrigin: html.url.origin, reviewId, original }))
  return yield* Effect.never
  })).pipe(Effect.provide(intakeServer))), { signal: stop.signal })
if (Exit.isFailure(exit) && !stop.signal.aborted) {
  console.error(Cause.pretty(exit.cause))
  process.exitCode = 1
}
