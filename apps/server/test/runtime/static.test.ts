import { pathToFileURL } from "node:url"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { loadStatic } from "../../src/runtime/static.ts"
import { start } from "./process.ts"

const dist = new URL("../../../web/dist/", import.meta.url)
const document = new URL("../../../../packages/contract/openapi.json", import.meta.url)

it.live("identifies each missing artifact and preserves filesystem failures", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = pathToFileURL(`${yield* tempFolder}/`)
    const index = new URL("index.html", folder)
    const openapi = new URL("openapi.json", folder)
    expect(yield* Effect.flip(loadStatic(folder, openapi))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "missing-index", location: decodeURIComponent(index.pathname),
    })
    yield* Effect.promise(() => Bun.write(index, "index"))
    expect(yield* Effect.flip(loadStatic(folder, openapi))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "missing-openapi", location: decodeURIComponent(openapi.pathname),
    })
    const invalid = new URL("index.html/child.json", folder)
    expect(yield* Effect.flip(loadStatic(folder, invalid))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "filesystem", location: decodeURIComponent(invalid.pathname),
      cause: { code: "ENOTDIR" },
    })
  })))

it.live("serves the built application, referenced assets and generated OpenAPI from a fresh process", () =>
  Effect.scoped(Effect.gen(function* () {
    const request = yield* start(yield* tempFolder)
    const index = yield* Effect.promise(() => Bun.file(new URL("index.html", dist)).text())
    for (const path of ["/?review=saved", "/index.html"]) {
      const response = yield* request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toMatch(/^text\/html\b/)
      expect(yield* Effect.promise(() => response.text())).toBe(index)
    }
    const assets = [...index.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
    expect(assets.length).toBeGreaterThan(0)
    for (const path of assets) {
      if (path === undefined) throw new Error("Missing asset path in the built index")
      const file = Bun.file(new URL(path.slice(1), dist))
      const response = yield* request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe(file.type)
      expect(yield* Effect.promise(() => response.bytes())).toEqual(yield* Effect.promise(() => file.bytes()))
    }
    const openapi = yield* request("/openapi.json")
    expect(openapi.status).toBe(200)
    expect(openapi.headers.get("content-type")).toMatch(/^application\/json\b/)
    expect(yield* Effect.promise(() => openapi.text())).toBe(yield* Effect.promise(() => Bun.file(document).text()))
    expect((yield* request("/absent")).status).toBe(404)
  })))
