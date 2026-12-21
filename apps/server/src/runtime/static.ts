import { config as settings } from "../config.ts"
import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { readdir, stat } from "node:fs/promises"
import { Effect, Predicate, Schema } from "effect"

export const bundle = new URL(settings.static.web, import.meta.url)
export const document = new URL(settings.static.document, import.meta.url)

class ArtifactLoadFailed extends Schema.TaggedError<ArtifactLoadFailed>()("ArtifactLoadFailed", {
  location: Schema.String,
  reason: Schema.Literals(["missing-index", "missing-head", "missing-openapi", "filesystem"]),
  cause: Schema.optional(Schema.Defect()),
}) {}

const requiredFile = (location: URL, missing: "missing-index" | "missing-openapi") => Effect.tryPromise({
  try: () => stat(location),
  catch: (cause) => new ArtifactLoadFailed({
    location: fileURLToPath(location),
    reason: Predicate.hasProperty(cause, "code") && cause.code === "ENOENT" ? missing : "filesystem",
    cause,
  }),
}).pipe(Effect.flatMap((entry) => entry.isFile()
  ? Effect.succeed(Bun.file(location))
  : Effect.fail(new ArtifactLoadFailed({ location: fileURLToPath(location), reason: missing }))))

const withHtmlOrigin = Effect.fnUntraced(function* (location: URL, file: Blob, htmlOrigin: string) {
  const text = yield* Effect.tryPromise({
    try: () => file.text(),
    catch: (cause) => new ArtifactLoadFailed({ location: fileURLToPath(location), reason: "filesystem", cause }),
  })
  const head = text.indexOf("</head>")
  if (head === -1) return yield* new ArtifactLoadFailed({ location: fileURLToPath(location), reason: "missing-head" })
  const meta = `<meta name="review-desk-html-origin" content="${Bun.escapeHTML(htmlOrigin)}" />`
  return new Blob([text.slice(0, head), meta, text.slice(head)], { type: file.type })
})

export const loadStatic = Effect.fnUntraced(function* (webFolder: URL = bundle, openapiFile: URL = document, htmlOrigin?: string) {
  const location = new URL(settings.static.index, webFolder)
  const file = yield* requiredFile(location, "missing-index")
  const index = htmlOrigin === undefined ? file : yield* withHtmlOrigin(location, file, htmlOrigin)
  const openapi = yield* requiredFile(openapiFile, "missing-openapi")
  const directory = fileURLToPath(webFolder)
  const indexFile = fileURLToPath(location)
  const assets = yield* Effect.tryPromise({
    try: () => readdir(directory, { recursive: true, withFileTypes: true }),
    catch: (cause) => new ArtifactLoadFailed({ location: directory, reason: "filesystem", cause }),
  })
  const files = new Map([
    ["/login", index], ["/consent", index], [settings.static.rootPath, index], [settings.static.indexPath, index], [settings.static.documentPath, openapi],
  ])
  for (const asset of assets) {
    if (!asset.isFile()) continue
    const location = join(asset.parentPath, asset.name)
    const path = `/${relative(directory, location).split(sep).map(encodeURIComponent).join("/")}`
    if (location !== indexFile && !files.has(path)) files.set(path, Bun.file(location))
  }
  return (method: string, path: string) => {
    const file = files.get(path)
    return method === "GET" && file !== undefined ? new Response(file) : new Response(null, { status: 404 })
  }
})
