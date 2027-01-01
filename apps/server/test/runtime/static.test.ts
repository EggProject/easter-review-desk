import { config as settings } from "../../src/settings.ts"
import { realpath } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { bundle as dist, document, loadStatic } from "../../src/runtime/settings.ts"
import { bundleDirectory } from "./bundle-assets.ts"
import { entry } from "./bundled-entry.ts"
import { openProcess, start } from "./process.ts"

const host = "127.0.0.1"
const configuredDesk = "https://review.example:8443"
const configuredHtml = "https://review.example:10000"
const configuredSplit = [`--desk-origin=${configuredDesk}`, `--html-origin=${configuredHtml}`]

const listener = (port: number) => Effect.acquireRelease(
  Effect.sync(() => Bun.serve({ hostname: host, port, fetch: () => new Response(null, { status: 204 }) })),
  (server) => Effect.promise(() => server.stop(true)),
)

const startPageReferences = (html: string): readonly string[] => {
  const paths = new Set<string>()
  for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    const value = match[1]
    if (value === undefined) continue
    let url: URL
    try {
      url = new URL(value, "http://build.invalid/")
    } catch {
      continue
    }
    if (url.origin !== "http://build.invalid" || url.pathname === "/") continue
    paths.add(url.pathname)
  }
  return [...paths]
}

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

it.live("serves a direct item link with the configured distinct HTML origin on separate listeners", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const htmlPort = yield* Effect.scoped(Effect.map(listener(0), (server) => Number(server.url.port)))
    const { request } = yield* openProcess(folder, undefined, ["--html-port", String(htmlPort), ...configuredSplit])
    const index = yield* Effect.promise(() => Bun.file(new URL(settings.static.index, dist)).text())
    const { reviewId } = yield* upload(request, form(textItem), "distinct HTML origin review")
    const meta = `<meta name="review-desk-html-origin" content="${configuredHtml}" />`
    const response = yield* request(`${settings.static.rootPath}?review=${encodeURIComponent(reviewId)}`, {
      headers: { "accept-encoding": "identity" },
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toMatch(/^text\/html\b/)
    expect(yield* Effect.promise(() => response.text())).toBe(index.replace("</head>", `${meta}</head>`))
  })))

it.live("serves the built application, referenced files and generated OpenAPI from a fresh process", () =>
  Effect.scoped(Effect.gen(function* () {
    const request = yield* start(yield* tempFolder, entry)
    const index = yield* Effect.promise(() => Bun.file(new URL(settings.static.index, dist)).text())
    const { reviewId } = yield* upload(request, form(textItem), "direct review link")
    const plainRequest = { headers: { "accept-encoding": "identity" } }
    for (const path of [`${settings.static.rootPath}?review=${encodeURIComponent(reviewId)}`, settings.static.indexPath]) {
      const response = yield* request(path, plainRequest)
      expect(response.status, path).toBe(200)
      expect(response.headers.get("content-type"), path).toMatch(/^text\/html\b/)
      expect(yield* Effect.promise(() => response.text()), path).toBe(index.replace("</head>", '<meta name="review-desk-html-origin" content="" /></head>'))
    }
    const references = startPageReferences(index)
    expect(references.length).toBeGreaterThan(0)
    for (const path of references) {
      const file = Bun.file(new URL(path.slice(1), dist))
      const response = yield* request(path, plainRequest)
      expect(response.status, path).toBe(200)
      expect(response.headers.get("content-type"), path).toBe(file.type)
      const actual = yield* Effect.promise(() => response.bytes())
      const expected = yield* Effect.promise(() => file.bytes())
      expect(Buffer.compare(actual, expected), path).toBe(0)
    }
    const assets = references.filter((path) => path.startsWith("/assets/"))
    expect(assets.length).toBeGreaterThan(0)
    const openapi = yield* request(settings.static.documentPath, plainRequest)
    expect(openapi.status).toBe(200)
    expect(openapi.headers.get("content-type")).toMatch(/^application\/json\b/)
    expect(yield* Effect.promise(() => openapi.text())).toBe(yield* Effect.promise(() => Bun.file(document).text()))
    expect((yield* request("/absent")).status).toBe(404)

    // The listener itself cuts a range out of the plain file and keeps the condition of a saved copy.
    const [script] = assets
    if (script === undefined) throw new Error("Missing script path in the built index")
    const part = yield* request(script, { headers: { range: "bytes=0-9", "accept-encoding": "gzip" } })
    expect([part.status, part.headers.get("content-encoding")]).toEqual([206, null])
    expect(yield* Effect.promise(() => part.bytes())).toEqual(
      yield* Effect.promise(() => Bun.file(new URL(script.slice(1), dist)).slice(0, 10).bytes()))
    const saved = yield* request(settings.static.rootPath, { headers: { "if-none-match": "*", "accept-encoding": "gzip" } })
    expect([saved.status, saved.headers.get("content-type"), saved.headers.get("content-encoding")]).toEqual([304, null, null])

    // What the sign-in page needs before its first screen, compressed. A lost split of the Desk exceeds the limit.
    const needed = [settings.static.indexPath, ...assets]
    const sizes = yield* Effect.promise(() => Promise.all([...new Set(needed)].map(async (path) =>
      Bun.gzipSync(await Bun.file(new URL(path.slice(1), dist)).bytes(), { level: settings.delivery.gzipLevel }).length)))
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(settings.tests.signInBytes)
  })))

it.live("compresses text, stores hashed files for good and checks every other file on each visit", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = pathToFileURL(`${yield* tempFolder}/`)
    const document = new URL("openapi.json", folder)
    const contents = {
      "index.html": "<head></head>", "openapi.json": "{}", "assets/entry-1.js": "export {}",
      "assets/entry-1.css": "a{}", "icon.svg": "<svg/>", "favicon.ico": "icon",
    }
    for (const [name, content] of Object.entries(contents)) yield* Effect.promise(() => Bun.write(new URL(name, folder), content))
    const read = yield* loadStatic(folder, document, "https://html.example")
    const bytes = (response: Response) => Effect.promise(() => response.bytes())
    for (const [name, content] of Object.entries(contents)) {
      const path = name === settings.static.index ? settings.static.rootPath : `/${name}`
      const get = (headers: Record<string, string>) => read("GET", path, new Headers(headers))
      const text = name !== "favicon.ico"
      const plain = get({})
      expect([plain.status, plain.headers.get("content-encoding")]).toEqual([200, null])
      const type = plain.headers.get("content-type"), etag = plain.headers.get("etag")
      const vary = text ? "accept-encoding" : null
      expect(plain.headers.get("vary")).toBe(vary)
      const cacheControl = name.startsWith("assets/") ? settings.delivery.hashedCacheControl : settings.delivery.cacheControl
      expect(plain.headers.get("cache-control")).toBe(cacheControl)
      const body = yield* bytes(plain)
      if (name !== settings.static.index) expect(new TextDecoder().decode(body)).toBe(content)

      for (const refused of ["", "identity", "br", "gzip;q=0", "gzip; Q=0.000, br", "gzip-foo", "x-gzipped"]) {
        const response = get({ "accept-encoding": refused })
        expect(response.headers.get("content-encoding"), refused).toBeNull()
        expect(yield* bytes(response), refused).toEqual(body)
      }
      for (const accepted of ["gzip", "GZip", "br, gzip;q=0.5", "gzip, deflate, br, zstd", "identity;q=0.5, gzip;q=1.0"]) {
        const response = get({ "accept-encoding": accepted })
        expect([response.headers.get("content-encoding"), response.headers.get("content-type"), response.headers.get("vary")], accepted)
          .toEqual([text ? "gzip" : null, type, vary])
        const received = yield* bytes(response)
        expect(text ? Bun.gunzipSync(received) : received, accepted).toEqual(body)
      }
      expect(get({ "accept-encoding": "gzip", range: "bytes=0-1" }).headers.get("content-encoding")).toBeNull()

      if (etag === null) throw new Error("Missing entity tag")
      expect(etag).toMatch(/^W\/"[0-9a-z]+"$/)
      for (const condition of [etag, etag.slice(2), `"other", ${etag}`, "*"]) {
        const saved = get({ "if-none-match": condition, "accept-encoding": "gzip" })
        expect([saved.status, ...["etag", "cache-control", "vary", "content-type", "content-encoding"]
          .map((header) => saved.headers.get(header))], condition).toEqual([304, etag, cacheControl, vary, null, null])
        expect((yield* bytes(saved)).length).toBe(0)
      }
      expect(get({ "if-none-match": '"other"' }).status).toBe(200)
    }
    // A new build changes the page and its tag, so a returning browser receives the new addresses.
    const old = read("GET", settings.static.rootPath, new Headers()).headers.get("etag")
    if (old === null) throw new Error("Missing entity tag")
    yield* Effect.promise(() => Bun.write(new URL(settings.static.index, folder), "<head></head>new"))
    const rebuilt = yield* loadStatic(folder, document, "https://html.example")
    const next = rebuilt("GET", settings.static.rootPath, new Headers({ "if-none-match": old }))
    expect(next.status).toBe(200)
    expect(yield* Effect.promise(() => next.text())).toContain("new")
  })))
