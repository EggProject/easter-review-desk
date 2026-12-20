import { config } from "../config.ts"
import { dirname, join, parse, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Effect, Exit, Schema, Scope } from "effect"

const entrySource = fileURLToPath(new URL("./feature-entry.ts", import.meta.url))
const root = parse(entrySource).root

export class StdioBundleError extends Schema.TaggedError<StdioBundleError>()("StdioBundleError", {
  directory: Schema.String,
  message: Schema.String,
}) {}

export const bundleStdioFeature = Effect.fnUntraced(function* (feature: URL) {
  const scope = yield* Scope.fork(yield* Effect.scope)
  return yield* Effect.gen(function* () {
    const directory = yield* tempFolder
    // Let Bun finish writing before interruption can release the directory.
    return yield* Effect.tryPromise({
      try: async () => {
        const featureSource = fileURLToPath(feature)
        const { success, logs, outputs } = await Bun.build({
          entrypoints: [entrySource, featureSource],
          outdir: directory,
          root,
          naming: { entry: config.stdio.bundle.entry },
          target: "bun",
          splitting: config.stdio.bundle.splitting,
          throw: config.stdio.bundle.throw,
        })
        if (!success) throw new Error(`Build failed for ${featureSource}\n${logs.map((log) => log.message).join("\n")}`)

        const entryOutput = (source: string) => join(directory, relative(root, dirname(source)), `${parse(source).name}.js`)
        const entryPath = entryOutput(entrySource)
        const featurePath = entryOutput(featureSource)
        const entryOutputs = new Set(outputs.filter((output) => output.kind === "entry-point").map((output) => output.path))
        if (!entryOutputs.has(entryPath) || !entryOutputs.has(featurePath)) {
          throw new Error(`Expected entry outputs at ${entryPath} and ${featurePath}. Found: ${[...entryOutputs].join(", ")}`)
        }
        return { directory, entryPath, featurePath }
      },
      catch: (cause) => new StdioBundleError({ directory, message: String(cause) }),
    }).pipe(Effect.uninterruptible)
  }).pipe(
    Scope.provide(scope),
    Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
  )
})

// Keep the stdio host and registrations in one split build so they share
// the same module instances when the host dynamically imports a feature.
export async function prebuildStdio(outdir: URL, features: URL[]) {
  const options = config.stdio.bundle
  const result = await Bun.build({
    root: fileURLToPath(new URL("../../../../", import.meta.url)),
    outdir: fileURLToPath(outdir),
    entrypoints: [entrySource, ...features.map(source => fileURLToPath(source))],
    naming: { entry: options.entry },
    target: "bun",
    splitting: options.splitting,
    throw: options.throw,
  })
  if (!result.success) throw new AggregateError(result.logs, "Stdio fixture build failed")
}
