import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { config as settings } from "../../src/config.ts"
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { openQueryHttp } from "../queries/http.ts"
import { openBatchStore } from "../reviews/batch/store.ts"
import { buildFixture } from "../../../../packages/test-kit/browser/decision-history/bundle.ts"
import { cases, type FixtureCase } from "../../../../packages/test-kit/browser/decision-history/cases.ts"
import { seedBeforeRestart, seedCase } from "./seed.ts"

const decodeCase = Schema.decodeUnknownOption(Schema.Literals(cases))

const fixture = Effect.scoped(Effect.gen(function* () {
  const folder = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(join(tmpdir(), "decision-history-"))),
    (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
  )
  const dist = yield* Effect.promise(() => buildFixture(folder))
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
        [settings.static.rootPath]: () => new Response(Bun.file(join(dist, settings.static.index))),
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
  if (scenario === "restart") yield* seedBeforeRestart(folder)
  return yield* openBatchStore(folder, Effect.gen(function* () {
    const { request, handler } = yield* openQueryHttp
    const result = yield* seedCase(folder, request, scenario)
    api = handler
    seeded.resolve(Response.json(result))
    return yield* Effect.never
  }))
}))

const controller = new AbortController()
process.once("SIGTERM", () => { controller.abort() })
process.once("SIGINT", () => { controller.abort() })
try {
  await Effect.runPromise(fixture, { signal: controller.signal })
} catch (error) {
  if (!controller.signal.aborted) throw error
}
