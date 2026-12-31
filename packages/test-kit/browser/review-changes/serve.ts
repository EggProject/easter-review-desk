import { config } from "@easter-review-desk/browser-harness/config"
import { mkdir, readdir } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { openChangesHttp, type QueryRequest } from "../../../../apps/server/test/mcp/tools/changes/http.ts"
import { openBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { annotateCase, withdrawCase } from "./cases.ts"

const seed = Effect.fnUntraced(function* (
  request: QueryRequest,
  folder: string,
) {
  const sql = yield* SqlClient.SqlClient
  const before = yield* picture(390, 10)
  const after = yield* picture(390, 20)
  const archive = yield* zipFile(folder, [
    member("regi/390.png", before),
    member("uj/390.png", after),
  ])
  const pairMeta = (reviewId: string, question: string, summary: string, width = 390) => ({
    ...base,
    reviewId,
    kind: "before-after" as const,
    title: annotateCase.title,
    question,
    summary,
    issueKey: withdrawCase.issueKey,
    page: withdrawCase.page,
    tags: ["keppar"],
    sides: [
      { id: "a" as const, label: "Régi", images: [{ path: `regi/${String(width)}.png`, width, commit: "commit-old" }] },
      { id: "b" as const, label: "Új", images: [{ path: `uj/${String(width)}.png`, width, commit: "commit-new" }] },
    ],
  })

  const at = (time: number) => (path: string, init?: RequestInit) => request(path, init, time)

  yield* sql`INSERT INTO review_identity (id) VALUES (${annotateCase.id}) ON CONFLICT (id) DO NOTHING`
  yield* upload(
    at(Date.parse("2026-01-01T09:00:00Z")),
    form(pairMeta(annotateCase.id, annotateCase.question, annotateCase.summary), ["pair.zip", archive]),
    annotateCase.id,
  )

  const round1 = Date.parse("2026-01-01T10:00:00Z")
  const decided = Date.parse("2026-01-01T11:00:00Z")
  const round2 = Date.parse("2026-01-02T10:00:00Z")
  yield* sql`INSERT INTO review_identity (id) VALUES (${withdrawCase.id}) ON CONFLICT (id) DO NOTHING`
  yield* upload(
    at(round1),
    form(pairMeta(withdrawCase.id, withdrawCase.round1Question, withdrawCase.round1Summary), ["pair.zip", archive]),
    withdrawCase.id,
  )
  const decisionResponse = yield* request(`/api/reviews/${withdrawCase.id}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ outcome: withdrawCase.decisionOutcome, note: withdrawCase.decisionNote }),
  }, decided)
  if (decisionResponse.status !== 200) {
    throw new Error(`Seeding the decision failed: ${String(decisionResponse.status)} ${JSON.stringify(yield* json(decisionResponse))}`)
  }
  const latest = yield* zipFile(folder, [
    member("regi/480.png", yield* picture(480, 30)),
    member("uj/480.png", yield* picture(480, 40)),
  ])
  yield* upload(
    at(round2),
    form(pairMeta(withdrawCase.id, withdrawCase.round2Question, withdrawCase.round2Summary, 480), ["pair.zip", latest]),
    withdrawCase.id,
  )
})

const { promise: termination, resolve } = Promise.withResolvers<undefined>()
function terminate() {
  resolve(undefined)
}
process.on("SIGTERM", terminate)
process.on("SIGINT", terminate)

try {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const tmpRoot = yield* tempFolder
    const webFolder = join(tmpRoot, "web")
    const dataFolder = join(tmpRoot, "data")
    yield* Effect.promise(() => Promise.all([mkdir(webFolder), mkdir(dataFolder)]))
    const dist = yield* Effect.promise(() => receivePage("review-changes", webFolder))
    const index = Bun.file(join(dist, "index.html"))
    const assetFolder = join(dist, "assets")
    const names = yield* Effect.promise(() => readdir(assetFolder))
    const assets = new Map(names.map((name) => [name, Bun.file(join(assetFolder, name))]))
    yield* openBatchStore(dataFolder, Effect.gen(function* () {
      const web = yield* openChangesHttp(dataFolder)
      yield* seed(web.request, dataFolder)
      const running = yield* Effect.acquireRelease(
        Effect.sync(() => Bun.serve({
          hostname: config.fixtures.host,
          port: config.fixtures.port,
          idleTimeout: 0,
          fetch(request) {
            const url = new URL(request.url)
            if (url.pathname.startsWith("/api/")) return web.handler(request)
            if (url.pathname === "/" || url.pathname === "/index.html") return new Response(index)
            if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 })
            const asset = assets.get(url.pathname.replace(/^\/assets\//, ""))
            return url.pathname.startsWith("/assets/") && asset !== undefined
              ? new Response(asset)
              : new Response(null, { status: 404 })
          },
        })),
        (server) => Effect.promise(() => server.stop(true)),
      )
      console.log(JSON.stringify({ url: running.url.origin }))
      yield* Effect.promise(() => termination)
    }))
  })))
} finally {
  process.off("SIGTERM", terminate)
  process.off("SIGINT", terminate)
}
