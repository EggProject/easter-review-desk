import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { fillTemplate } from "../compose/fill.ts"
import { readComposeModel } from "../compose/model.ts"
import { nasTemplateValues } from "../compose/nas-values.ts"
import type { NasConfig } from "../config/nas-config.ts"
import { storedText } from "../config/stored.ts"
import { source } from "../paths.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"
import { buildImages, imageNames } from "./images.ts"
import { imageTag } from "./tag.ts"
import { verifyArchive } from "./verify.ts"

export class PackageFileProblem extends Schema.TaggedError<PackageFileProblem>()("PackageFileProblem", {
  file: Schema.String,
  reason: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `${this.file}: ${this.reason}`
  }
}

const read = (file: string, reason: string) => Effect.tryPromise({
  try: () => readFile(file, "utf8"),
  catch: (cause) => new PackageFileProblem({ file, reason, cause }),
})

const save = (file: string, text: string) => Effect.tryPromise({
  try: () => writeFile(file, text),
  catch: (cause) => new PackageFileProblem({ file, reason: "nem írható", cause }),
}).pipe(Effect.as(file))

const fill = Effect.fnUntraced(function* (name: "nasCompose" | "nasPostgresCompose" | "serveDesk" | "serveHtml", values: Readonly<Record<string, string>>) {
  const file = source(name)
  return yield* fillTemplate(config.sources[name], yield* read(file, "a sablon nem olvasható"), values)
})

// Prepares in the work folder everything the installer uploads besides the secrets: the images, the filled
// compose and serve files and the stored settings.
export const preparePackage = Effect.fnUntraced(function* (settings: NasConfig, folder: string) {
  const tag = yield* imageTag
  yield* buildImages(settings, tag, folder)
  const archive = join(folder, config.output.images)
  const images = imageNames(settings, tag)
  yield* verifyArchive(archive, images, settings.PLATFORM)
  const values = nasTemplateValues(settings, tag)
  // DB=postgres selects the template with the PostgreSQL service; the SQLite template stays as it was.
  const compose = yield* fill(settings.DB === "postgres" ? "nasPostgresCompose" : "nasCompose", values)
  const files = {
    compose: yield* save(join(folder, config.output.compose), compose),
    serveDesk: yield* save(join(folder, config.output.serveDesk), yield* fill("serveDesk", values)),
    serveHtml: yield* save(join(folder, config.output.serveHtml), yield* fill("serveHtml", values)),
    settings: yield* save(join(folder, config.output.settings), storedText(settings)),
  }
  const model = yield* readComposeModel(compose)
  yield* say(`A csomag kész (címke: ${tag})`)
  return { tag, images, archive, compose, model, files }
})

export type NasPackage = Effect.Success<ReturnType<typeof preparePackage>>
