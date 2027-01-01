import { config, decodeConfig, runServerCommand, ConflictingAuthority, requestTrust, submissionPath } from "../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { frameBindingPath, frameReceiptLimit, bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { pathToFileURL } from "node:url"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { validateFrameSettings } from "@easter-review-desk/hyper-transport/http/html/routes"
import { transport } from "../src/runtime/serve.ts"
import { bundle, document as description, loadStatic } from "../src/runtime/settings.ts"
import { uploadBundle } from "./html/bundle.ts"
import { withHtmlListeners } from "./html/listeners.ts"

// Each worker has its own module graph. Exercise the same JSON imports as startup.
vi.mock("../config.json", async (load) => {
  const { default: original } = await load<{ default: typeof import("../config.json") }>()
  return { default: {
    ...original,
    version: "1.2.3",
    listener: {
      ...original.listener, host: "localhost", port: 0,
      deskOrigin: "https://desk.test", htmlOrigin: "https://html.test", htmlPort: 8444,
    },
    protocols: ["https:"],
    aliases: ["localhost"],
    wildcardDestination: "localhost",
    idleSeconds: 1,
    maxRequestBytes: 1024,
    extension: { ...original.extension, origin: `chrome-extension://${"b".repeat(32)}` },
    frame: { ...original.frame, keyBytes: 64, cacheControl: "no-store, private", sandbox: "sandbox allow-scripts allow-same-site-none-cookies; object-src 'none'" },
    static: { ...original.static,
      web: original.static.web.replace(/\/$/, "-test/"),
      document: original.static.document.replace(".json", "-test.json"),
      rootPath: "/home", index: "start.html", indexPath: "/app", documentPath: "/spec" },
    archiveBatchChunks: 1,
    tests: { ...original.tests, archiveReadBytes: 1024, shutdownMs: 1, disableListenLog: false, disableLogger: false },
  } }
})

vi.mock(import("@easter-review-desk/domain-schemas/config.json"), async (load) => {
  const { default: original } = await load()
  return { default: { ...original, frameNameBytes: 128 } }
})

it("requires every field, rejects unknown keys at each level and freezes decoded values", () => {
  for (const [name, section] of Object.entries(config)) {
    expect(() => decodeConfig({ ...config, [name]: undefined })).toThrow()
    if (typeof section !== "object") continue
    expect(Object.isFrozen(section)).toBe(true)
  }
  for (const name of ["listener", "extension", "auth", "frame", "static", "delivery", "tests", "storage", "database"] as const) {
    const section = config[name]
    expect(() => decodeConfig({ ...config, [name]: { ...section, extra: true } })).toThrow()
    for (const key of Object.keys(section)) {
      expect(() => decodeConfig({ ...config, [name]: { ...section, [key]: undefined } })).toThrow()
    }
  }
  expect(Object.isFrozen(config)).toBe(true)
  expect(() => decodeConfig(null)).toThrow()
})

it("accepts exactly two distinct canonical Chrome extension origins and rejects invalid or duplicate pairs", () => {
  const installed = `chrome-extension://${"a".repeat(32)}`
  const unpacked = `chrome-extension://${"p".repeat(32)}`
  const [registeredInstalled, registeredUnpacked] = config.auth.extensionOrigins
  expect(registeredInstalled).not.toBe(registeredUnpacked)
  const decoded = decodeConfig({ ...config, auth: { ...config.auth, extensionOrigins: [installed, unpacked] } })
  expect(decoded.auth.extensionOrigins).toStrictEqual([installed, unpacked])
  for (const extensionOrigins of [
    [registeredInstalled, registeredInstalled],
    [registeredUnpacked, registeredUnpacked],
    [installed],
    [installed, unpacked, installed],
    [installed, `chrome-extension://${"q".repeat(32)}`],
    [installed, `chrome-extension://${"A".repeat(32)}`],
    [installed, `chrome-extension://${"a".repeat(31)}`],
    [installed, `chrome-extension://${"p".repeat(33)}`],
    [installed, `${unpacked}/`],
    [installed, unpacked.replace("chrome-extension://", "https://")],
    [installed, `${unpacked} `],
    [installed, 32],
    "chrome-extension://",
  ]) {
    expect(() => decodeConfig({ ...config, auth: { ...config.auth, extensionOrigins } }),
      JSON.stringify(extensionOrigins)).toThrow()
  }
})

it("takes the socket connection limit from the PostgreSQL test settings", () => {
  const tests = { ...config.tests, pgliteMaxConnections: 5 }
  expect(decodeConfig({ ...config, tests }).tests).toMatchObject({ pgliteMaxConnections: 5 })
  for (const pgliteMaxConnections of [0, -1, 1.5, "4"]) {
    expect(() => decodeConfig({ ...config, tests: { ...tests, pgliteMaxConnections } })).toThrow()
  }
})

it("refuses invalid settings before serving", () => {
  expect(() => validateFrameSettings({ ...config, static: { ...config.static, rootPath: frameBindingPath } })).toThrow()
  expect(() => validateFrameSettings({ ...config, frame: { ...config.frame, tokenBytes: config.frame.tokenBytes + 1 } })).toThrow()
  for (const patch of [
    ...[{ database: "store" }, { media: "." }, { media: "a/b" },
      { intakePrefix: "../" }, { archivePrefix: "unsafe" }, { submissionPrefix: ".x/other-" },
      { payload: "a".repeat(248) }, { pictures: "b".repeat(248) },
      { singleFile: ".." }, { payload: "/root" }, { pictures: "" }, { noFollow: false }, { pictureExtension: ".jpg" },
    ].map((value) => ({ storage: { ...config.storage, ...value } })),
    { database: { ...config.database, driver: "mysql" } },
    ...[{ port: 0 }, { port: 65536 }, { maxConnections: 2 }, { collation: "en_US" }]
      .map((value) => ({ database: { postgres: { ...config.database.postgres, ...value } } })),
    { archiveWriteConcurrency: 0 }, { archiveWriteConcurrency: -1 }, { archiveWriteConcurrency: 1.5 },
    { mediaReadBytes: 0 }, { mediaReadBytes: 1.5 }, { mediaReadBytes: 2 ** 53 },
    { archiveBatchChunks: 0 }, { archiveBatchChunks: 65 }, { archiveBatchChunks: 1.5 },
    ...[{ pairConcurrency: 1 }, { fanoutConcurrency: 1 }, { blockBytes: 0 }, { blockBytes: config.tests.recordingBytes + 1 },
      { recordingBytes: config.tests.bunBodyLimit }, { multipartBytes: config.tests.recordingBytes },
      { intakeBodyLimit: config.tests.multipartBytes }, { recordingCrc32: -1 }, { recordingSha256: "invalid" },
    ].map((value) => ({ tests: { ...config.tests, ...value } })),
    { tests: { ...config.tests, archiveReadBytes: 0 } }, { tests: { ...config.tests, archiveReadBytes: 2 ** 31 } },
    { tests: { ...config.tests, disableLogger: 0 } },
    { extra: true }, { version: "bad" }, { protocols: ["file:"] }, { aliases: ["desk.example"] },
    { aliases: ["localhost", "localhost"] }, { wildcards: ["[::]"] }, { wildcardDestination: "[::1]" },
    { idleSeconds: -1 }, { idleSeconds: 256 }, { maxRequestBytes: 0 }, { maxRequestBytes: 2 ** 53 },
    ...[{ port: "0" }, { port: 65536 }, { host: "bad/host" }, { htmlPort: 1, deskOrigin: null }, { htmlPort: 0 },
      { deskOrigin: "http://desk" }, { htmlOrigin: "https://[::]" },
      { deskOrigin: "https://desk", htmlOrigin: "https://desk" },
    ].map((value) => ({ listener: { ...config.listener, ...value } })),
    ...[{ method: "PUT" }, { origin: "chrome-extension://x" }, { submissionSuffix: "/assign" }]
      .map((value) => ({ extension: { ...config.extension, ...value } })),
    ...[{ cacheControl: "public" }, { keyBytes: 31 }, { tokenBytes: 0 }, { contentTypeOptions: "" },
      { sandbox: "sandbox allow-scripts allow-same-site-none-cookies allow-same-origin" }].map((value) => ({ frame: { ...config.frame, ...value } })),
    ...[{ web: "/" }, { document: "file:///etc/passwd" }, { index: "../index.html" },
      { rootPath: config.static.indexPath }, { documentPath: "/api/tasks" },
    ].map((value) => ({ static: { ...config.static, ...value } })),
    ...[{ gzipLevel: 0 }, { gzipLevel: 10 }, { gzipLevel: 1.5 }, { hashedFolder: "/" }, { cacheControl: "public" },
      { hashedCacheControl: "no-cache" },
    ].map((value) => ({ delivery: { ...config.delivery, ...value } })),
    { tests: { ...config.tests, signInBytes: 0 } },
    { tests: { ...config.tests, shutdownMs: -1 } }, { tests: { ...config.tests, disableListenLog: 0 } },
  ]) expect(() => decodeConfig({ ...config, ...patch }), JSON.stringify(patch)).toThrow()
})

it.live("applies listener defaults, CLI overrides, published protocols and extension restrictions", () =>
  Effect.gen(function* () {
    const postgres = ["--postgres-host=localhost", "--postgres-database=desk", "--postgres-user=desk", "--postgres-password-file=password"]
    yield* runServerCommand(["--data-dir=.", ...postgres], (input) => Effect.sync(() => {
      expect(input).toMatchObject(config.listener)
      const trust = requestTrust({ ...input, host: "::" }, 8123)
      if (trust instanceof ConflictingAuthority) throw trust
      expect(trust.desk.origin).toBe("https://desk.test")
      const local = requestTrust({ host: "::", port: 0, dataFolder: "." }, 8123)
      if (local instanceof ConflictingAuthority) throw local
      expect(local.desk.origin).toBe("http://localhost:8123")
      const check = (origin: string) => trust.check(new Request(new URL(submissionPath, trust.desk), {
        method: "POST", headers: { origin, host: trust.desk.host },
      }))
      expect(check(config.extension.origin)).toBe(submissionPath)
      expect(check(`chrome-extension://${"a".repeat(32)}`)).toMatchObject({ status: 403 })
      const token = (origin: string, role?: "shared" | "desk" | "html", host = trust.desk.host) =>
        trust.check(new Request(new URL("/api/auth/oauth2/token", trust.desk), {
          method: "POST", headers: { origin, host },
        }), role)
      for (const origin of config.auth.extensionOrigins) {
        expect(token(origin)).toBe("/api/auth/oauth2/token")
        expect(token(origin, "desk")).toBe("/api/auth/oauth2/token")
        expect(token(origin, "html")).toMatchObject({ status: 403 })
      }
      expect(token(`chrome-extension://${"a".repeat(32)}`)).toMatchObject({ status: 403 })
      expect(token(config.auth.extensionOrigins[0], "shared", new URL("https://html.test").host)).toMatchObject({ status: 403 })
    }))
    yield* runServerCommand([
      ...postgres, "--data-dir=.", "--host=desk", "--port=4444", "--html-port=0",
      "--desk-origin=https://override.test", "--html-origin=https://frame.test",
    ], (input) => Effect.sync(() => {
      expect(input).toMatchObject({
        host: "desk", port: 4444, htmlPort: 0, deskOrigin: "https://override.test", htmlOrigin: "https://frame.test",
      })
    }))
    yield* Effect.flip(runServerCommand(["--data-dir=.", "--desk-origin=http://desk", ...postgres], () => Effect.void))
  }))

it.live("serves only the configured aliases of the generated index and description", () =>
  Effect.scoped(Effect.gen(function* () {
    expect(bundle.pathname.endsWith("/apps/web/dist-test/")).toBe(true)
    expect(description.pathname.endsWith("/packages/contract/openapi-test.json")).toBe(true)
    const folder = pathToFileURL(`${yield* tempFolder}/`)
    const document = new URL("schema.json", folder)
    yield* Effect.promise(() => Bun.write(new URL("start.html", folder), "app"))
    yield* Effect.promise(() => Bun.write(document, "spec"))
    const read = yield* loadStatic(folder, document)
    for (const path of ["/home", "/app"]) expect(yield* Effect.promise(() => read("GET", path, new Headers()).text())).toBe("app")
    expect(yield* Effect.promise(() => read("GET", "/spec", new Headers()).text())).toBe("spec")
    for (const path of ["/", "/start.html", "/openapi.json"]) expect(read("GET", path, new Headers()).status).toBe(404)
  })))

it.live("honors the alternate contract byte budget and stricter response headers on real listeners", () =>
  withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
    const stored = yield* uploadBundle(folder, desk)
    const page = new URL(bundlePath(stored.reviewId, stored.round, "index.html"), html)
    const response = yield* Effect.promise(() => fetch(page, { headers: { "sec-fetch-dest": "iframe" } }))
    expect(response.headers.get("content-security-policy")).toBe(config.frame.sandbox)
    expect(response.headers.get("cache-control")).toBe(config.frame.cacheControl)
    const receipt = /data-frame-binding="([^"]+)"/.exec(yield* Effect.promise(() => response.text()))?.[1]
    if (!receipt) throw new Error("Missing frame receipt")
    const body = decodeURIComponent(receipt)
    expect(frameReceiptLimit).toBe(128 * contractConfig.frameEscapeUnits + contractConfig.frameOverheadBytes)
    for (const extra of [0, 1]) {
      const result = yield* Effect.promise(() => fetch(new URL(frameBindingPath, html), {
        method: "POST", headers: { origin: new URL(desk).origin },
        body: body + " ".repeat(frameReceiptLimit + extra - Buffer.byteLength(body)),
      }))
      expect(result.status).toBe(extra === 0 ? 204 : 400)
      expect(result.headers.get("cache-control")).toBe(config.frame.cacheControl)
    }
  })))

it("encodes identifiers and individual member segments without changing separators", () => {
  expect(bundlePath("a/b?#", 1, "an entry/a%b.html")).toBe("/html/a%2Fb%3F%23/1/an%20entry/a%25b.html")
})

it.live("applies the configured transport ceiling before dispatch", () =>
  Effect.scoped(Effect.gen(function* () {
    expect(transport.idleTimeout).toBe(config.idleSeconds)
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        ...transport, hostname: kit.fixtures.host, port: kit.fixtures.port,
        fetch: () => new Response(null, { status: 204 }),
      })),
      (bound) => Effect.promise(() => bound.stop(true)),
    )
    for (const extra of [0, 1]) {
      const result = yield* Effect.promise(() => fetch(server.url, {
        method: "POST", body: "a".repeat(config.maxRequestBytes + extra),
      }))
      expect(result.status).toBe(extra === 0 ? 204 : 413)
    }
  })))
