import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { readdir, stat } from "node:fs/promises"
import { Effect, Predicate, Schema } from "effect"

const bundle = new URL("../../../web/dist/", import.meta.url)
const document = new URL("../../../../packages/contract/openapi.json", import.meta.url)

class ArtifactLoadFailed extends Schema.TaggedError<ArtifactLoadFailed>()("ArtifactLoadFailed", {
  location: Schema.String,
  reason: Schema.Literals(["missing-index", "missing-openapi", "filesystem"]),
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

export const loadStatic = Effect.fnUntraced(function* (webFolder: URL = bundle, openapiFile: URL = document) {
  const index = yield* requiredFile(new URL("index.html", webFolder), "missing-index")
  const openapi = yield* requiredFile(openapiFile, "missing-openapi")
  const directory = fileURLToPath(webFolder)
  const assets = yield* Effect.tryPromise({
    try: () => readdir(directory, { recursive: true, withFileTypes: true }),
    catch: (cause) => new ArtifactLoadFailed({ location: directory, reason: "filesystem", cause }),
  })
  const files = new Map([
    ["/", index], ["/index.html", index], ["/openapi.json", openapi],
  ])
  for (const asset of assets) {
    if (!asset.isFile()) continue
    const location = join(asset.parentPath, asset.name)
    const path = `/${relative(directory, location).split(sep).map(encodeURIComponent).join("/")}`
    if (!files.has(path)) files.set(path, Bun.file(location))
  }
  return (method: string, path: string) => {
    const file = files.get(path)
    return method === "GET" && file !== undefined ? new Response(file) : new Response(null, { status: 404 })
  }
})
