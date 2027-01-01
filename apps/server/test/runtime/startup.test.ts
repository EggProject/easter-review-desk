import { openTestPostgres, postgresFlags, testDatabase } from "./postgres.ts"
import { config as settings } from "../../src/settings.ts"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { HttpRouter } from "effect/http"
import { vi } from "vitest"
import { RouteFactory } from "../../src/runtime/routes.ts"
import { serve } from "../../src/runtime/serve.ts"
import { openProcess, spawnEntry } from "./process.ts"

const host = settings.listener.host

const probe = Effect.fnUntraced(function* (folder: string, args: string[]) {
  const child = yield* Effect.acquireRelease(
    Effect.sync(() => spawnEntry(folder, args)),
    (running) => Effect.promise(async () => { running.kill(); await running.exited }),
  )
  const [status, stdout] = yield* Effect.promise(() => Promise.all([child.exited, new Response(child.stdout).text()]))
  expect(status).not.toBe(0)
  const readiness = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ url: Schema.URLFromString })))
  expect(stdout.split("\n").some((line) => readiness(line)._tag === "Some")).toBe(false)
})

const data = ["--data-dir", "first"]

it.live.each([
  { flags: [] }, { flags: ["--data-dir"] }, { flags: [...data, "--host="] }, { flags: [...data, "--port=65536"] },
  { flags: [...data, "--unknown"] }, { flags: [...data, "--host", host, "--host=localhost"] },
  { flags: [...data, `--host=${host}`, "--host", host] },
  { flags: [...data, "--port=bad", "--port", "0"] }, { flags: [...data, "--port", "0", "--port=bad"] },
  { flags: [...data, "--port=0", "--port=0"] }, { flags: [...data, "--data-dir=second"] },
])("rejects exact argv $flags before initializing data", ({ flags }) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* probe(folder, [...postgresFlags(testDatabase(folder)), ...flags])
    expect(yield* Effect.promise(() => readdir(folder))).toStrictEqual([])
  })))

const listener = (port: number) => Effect.acquireRelease(
  Effect.sync(() => Bun.serve({ hostname: host, port, fetch: () => new Response(null, { status: 204 }) })),
  (server) => Effect.promise(() => server.stop(true)),
)

it.live("fails startup on an occupied address and releases the fixture listener", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const port = yield* Effect.scoped(Effect.gen(function* () {
      const { url } = yield* listener(0)
      const port = Number(url.port)
      const args = ["--host", host, "--port", url.port, "--data-dir", join(folder, "child")]
      const database = yield* openTestPostgres(folder)
      yield* probe(folder, [...postgresFlags(database), ...args])
      const error = yield* Effect.flip(serve({ host, port, dataFolder: join(folder, "in-process"), database }))
      expect(error).toMatchObject({ _tag: "ListenerBindingFailed", host, port })
      expect(error).toHaveProperty("cause")
      expect((yield* Effect.promise(() => fetch(url))).status).toBe(204)
      return port
    }))
    expect(Number((yield* listener(port)).url.port)).toBe(port)
  })))

it.live.each([{ synchronous: true }, { synchronous: false }])("releases the listener on router initialization failure ($synchronous)", ({ synchronous }) =>
  Effect.scoped(Effect.gen(function* () {
    const cause = new Error("Broken route registration")
    let port = 0
    const routes = Layer.succeed(RouteFactory, (_folder, url) => {
      port = Number(url.port)
      if (synchronous) throw cause
      return Layer.effectDiscard(Effect.flatMap(HttpRouter.HttpRouter, () => Effect.die(cause)))
    })
    const log = yield* Effect.acquireRelease(
      Effect.sync(() => vi.spyOn(console, "log")),
      (spy) => Effect.sync(() => { spy.mockRestore() }),
    )
    const error = yield* Effect.flip(serve({
      host, port: 0, dataFolder: yield* tempFolder, database: yield* openTestPostgres(yield* tempFolder),
    }).pipe(Effect.provide(routes)))
    expect(error).toMatchObject({ _tag: "RouterInitializationFailed", cause })
    expect(log).not.toHaveBeenCalled()
    expect(port).toBeGreaterThan(0)
    expect(Number((yield* listener(port)).url.port)).toBe(port)
  })))

it.live("rejects a known authority collision before creating the data directory", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const error = yield* Effect.flip(serve({
      host: "localhost", port: 8123, htmlOrigin: "https://localhost:8123", dataFolder: join(folder, "data"),
      database: testDatabase(folder),
    }))
    expect(error).toMatchObject({ _tag: "ConflictingAuthority" })
    expect(yield* Effect.promise(() => readdir(folder))).toStrictEqual([])
  })))

it.live("emits exactly one readiness line and keeps stdout clear while serving authenticated requests", () =>
  Effect.gen(function* () {
    const output: string[] = []
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      output.push(String(chunk))
      return true
    })
    try {
      yield* Effect.scoped(Effect.gen(function* () {
        const { request } = yield* openProcess(yield* tempFolder)
        for (const path of ["/openapi.json", "/api/preferences", "/api/decisions"]) {
          const response = yield* request(path)
          expect(response.status).toBe(200)
          yield* Effect.promise(() => response.arrayBuffer())
        }
      }))
      expect(output.join("")).toBe("")
    } finally {
      stdout.mockRestore()
    }
  }))
