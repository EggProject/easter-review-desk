import { config as settings } from "../../src/config.ts"
import { realpath } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { bundle as dist, document, loadStatic } from "../../src/runtime/static.ts"
import { bundleDirectory } from "./bundle-assets.ts"
import { entry } from "./bundled-entry.ts"
import { start } from "./process.ts"

it.live("resolves the bundled server's web and OpenAPI paths to the production artifacts", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const location = yield* Effect.promise(() => bundleDirectory(folder))
    const base = pathToFileURL(`${location}/main.js`)
    for (const [path, original] of [[settings.static.web, dist], [settings.static.document, document]] as const) {
      const resolved = yield* Effect.promise(() => realpath(new URL(path, base)))
      expect(resolved).toBe(yield* Effect.promise(() => realpath(original)))
    }
  })))

it.live("identifies each missing artifact and preserves filesystem failures", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = pathToFileURL(`${yield* tempFolder}/`)
    const index = new URL(settings.static.index, folder)
    const openapi = new URL("openapi.json", folder)
    expect(yield* Effect.flip(loadStatic(folder, openapi))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "missing-index", location: decodeURIComponent(index.pathname),
    })
    yield* Effect.promise(() => Bun.write(index, "index"))
    expect(yield* Effect.flip(loadStatic(folder, openapi))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "missing-openapi", location: decodeURIComponent(openapi.pathname),
    })
    const invalid = new URL(`${settings.static.index}/child.json`, folder)
    expect(yield* Effect.flip(loadStatic(folder, invalid))).toMatchObject({
      _tag: "ArtifactLoadFailed", reason: "filesystem", location: decodeURIComponent(invalid.pathname),
      cause: { code: "ENOTDIR" },
    })
  })))

it.live("serves the built application, referenced assets and generated OpenAPI from a fresh process", () =>
  Effect.scoped(Effect.gen(function* () {
    const request = yield* start(yield* tempFolder, entry)
    const index = yield* Effect.promise(() => Bun.file(new URL(settings.static.index, dist)).text())
    for (const path of [`${settings.static.rootPath}?review=saved`, settings.static.indexPath]) {
      const response = yield* request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toMatch(/^text\/html\b/)
      expect(yield* Effect.promise(() => response.text())).toBe(index.replace("</head>", '<meta name="review-desk-html-origin" content="" /></head>'))
    }
    const assets = [...index.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
    expect(assets.length).toBeGreaterThan(0)
    for (const path of assets) {
      if (path === undefined) throw new Error("Missing asset path in the built index")
      const file = Bun.file(new URL(path.slice(1), dist))
      const response = yield* request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe(file.type)
      const actual = yield* Effect.promise(() => response.bytes())
      const expected = yield* Effect.promise(() => file.bytes())
      expect(Buffer.compare(actual, expected), path).toBe(0)
    }
    const openapi = yield* request(settings.static.documentPath)
    expect(openapi.status).toBe(200)
    expect(openapi.headers.get("content-type")).toMatch(/^application\/json\b/)
    expect(yield* Effect.promise(() => openapi.text())).toBe(yield* Effect.promise(() => Bun.file(document).text()))
    expect((yield* request("/absent")).status).toBe(404)
  })))
