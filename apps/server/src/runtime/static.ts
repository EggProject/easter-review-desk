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

// Answers of these types also exist compressed.
const compressible = /^(?:text\/|application\/json|image\/svg)/

// Compressed once at the start. The plain answer still comes from the file itself.
async function prepare(path: string, file: Blob) {
  const { hashedFolder, hashedCacheControl, cacheControl, gzipLevel: level } = settings.delivery
  const bytes = await file.bytes()
  const compressed = compressible.test(file.type) ? Bun.gzipSync(bytes, { level }) : undefined
  const tag = `"${Bun.hash(bytes).toString(36)}"`
  // The plain and the compressed answer share the entity tag, so it is weak.
  const validators = new Headers({
    "cache-control": path.startsWith(hashedFolder) ? hashedCacheControl : cacheControl,
    etag: `W/${tag}`,
  })
  if (compressed !== undefined) validators.set("vary", "accept-encoding")
  return { file, tag, compressed, validators }
}

// If-None-Match compares weakly, and * stands for any current file.
const isUnchanged = (condition: string, tag: string) =>
  condition.split(",").some((entry) => ["*", tag].includes(entry.trim().replace(/^W\//, "")))

// Only the whole coding name counts, and a zero quality value refuses it.
const acceptsGzip = (accepted: string) => accepted.split(",").some((entry) => {
  const [coding, ...parameters] = entry.split(";").map((part) => part.trim().toLowerCase())
  return coding === "gzip" && !parameters.some((parameter) => /^q=0(?:\.0*)?$/.test(parameter))
})

function respond({ file, tag, compressed, validators }: Awaited<ReturnType<typeof prepare>>, request: Headers) {
  if (isUnchanged(request.get("if-none-match") ?? "", tag)) return new Response(null, { status: 304, headers: validators })
  const headers = new Headers(validators)
  headers.set("content-type", file.type)
  // A range counts the bytes of the file, so it is cut from the plain file.
  if (compressed === undefined || request.has("range") || !acceptsGzip(request.get("accept-encoding") ?? "")) {
    return new Response(file, { headers })
  }
  headers.set("content-encoding", "gzip")
  return new Response(compressed, { headers })
}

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
  const files = new Map<string, Blob>()
  for (const asset of assets) {
    if (!asset.isFile()) continue
    const location = join(asset.parentPath, asset.name)
    if (location !== indexFile) files.set(`/${relative(directory, location).split(sep).map(encodeURIComponent).join("/")}`, Bun.file(location))
  }
  files.set(settings.static.indexPath, index).set(settings.static.documentPath, openapi)
  const prepared = new Map(yield* Effect.tryPromise({
    try: () => Promise.all([...files].map(async ([path, file]) => [path, await prepare(path, file)] as const)),
    catch: (cause) => new ArtifactLoadFailed({ location: directory, reason: "filesystem", cause }),
  }))
  const pages = new Set(["/login", "/consent", settings.static.rootPath])
  return (method: string, path: string, headers: Headers) => {
    const file = prepared.get(pages.has(path) ? settings.static.indexPath : path)
    return method === "GET" && file !== undefined ? respond(file, headers) : new Response(null, { status: 404 })
  }
})
