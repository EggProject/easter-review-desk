import { config as kit } from "@easter-review-desk/browser-harness/config"
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { receivePage } from "../../../../../scripts/browser/receive-page.mts"
import { cases, type FixtureCase } from "../../browser/decision-history/cases.ts"

const decodeCase = Schema.decodeUnknownOption(Schema.Literals(cases))

export const serveHistory = Effect.fnUntraced(function* (assets: { rootPath: string, index: string }) {
  const folder = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(join(tmpdir(), "decision-history-"))),
    (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
  )
  const dist = yield* Effect.promise(() => receivePage("decision-history", folder))
  const files = yield* Effect.promise(() => readdir(join(dist, "assets")))
  const selected = Promise.withResolvers<FixtureCase>()
  const seeded = Promise.withResolvers<Response>()
  let selectedCase = false
  let api: ((request: Request) => Promise<Response>) | undefined
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      routes: {
        [assets.rootPath]: () => new Response(Bun.file(join(dist, assets.index))),
        "/favicon.ico": () => new Response(null, { status: 204 }),
        ...Object.fromEntries(files.map((file) => [
          `/assets/${file}`, () => new Response(Bun.file(join(dist, "assets", file))),
        ])),
        "/fixture/:scenario": {
          POST(request) {
            const scenario = decodeCase(request.params.scenario)
            if (scenario._tag === "None") return new Response(null, { status: 400 })
            if (selectedCase) return new Response(null, { status: 409 })
            selectedCase = true
            selected.resolve(scenario.value)
            return seeded.promise
          },
        },
      },
      fetch(request) {
        return api?.(request) ?? new Response(null, { status: 404 })
      },
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  const scenario = yield* Effect.promise(() => selected.promise)
  return {
    scenario, folder,
    ready(handler: (request: Request) => Promise<Response>, result: unknown) {
      api = handler
      seeded.resolve(Response.json(result))
    },
  }
})
