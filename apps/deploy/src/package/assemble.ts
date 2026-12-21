import { mkdir, realpath, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { fillTemplate } from "../compose/fill.ts"
import { readComposeModel } from "../compose/model.ts"
import { nasTemplateValues } from "../compose/nas-values.ts"
import type { NasConfig } from "../config/nas-config.ts"
import { repositoryRoot, source } from "../paths.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"
import { buildImages, imageNames } from "./images.ts"
import { ensureSecrets } from "./secrets.ts"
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
})

const fill = Effect.fnUntraced(function* (name: "nasCompose" | "nasPostgresCompose" | "serveDesk" | "serveHtml", values: Readonly<Record<string, string>>) {
  const file = source(name)
  return yield* fillTemplate(config.sources[name], yield* read(file, "a sablon nem olvasható"), values)
})

// Prepares everything the installer uploads: images, filled compose and serve files, secret env files.
export const preparePackage = Effect.fnUntraced(function* (settings: NasConfig, build: boolean) {
  const directory = settings.PACKAGE_DIR
  yield* Effect.tryPromise({
    try: () => mkdir(directory, { recursive: true, mode: config.output.directoryMode }),
    catch: (cause) => new PackageFileProblem({ file: directory, reason: "a csomag mappája nem hozható létre", cause }),
  })
  const resolved = yield* Effect.tryPromise({
    try: () => realpath(directory),
    catch: (cause) => new PackageFileProblem({ file: directory, reason: "a PACKAGE_DIR nem olvasható", cause }),
  })
  if ((resolved + "/").startsWith(repositoryRoot)) {
    return yield* new PackageFileProblem({ file: directory, reason: "a PACKAGE_DIR a repón kívül legyen" })
  }
  const secrets = yield* ensureSecrets(directory, settings.DB === "postgres")
  const tagFile = join(directory, config.output.tag)
  const tag = build
    ? yield* imageTag
    : (yield* read(tagFile, "nincs kész image-csomag; futtasd a parancsot --no-build nélkül")).trim()
  if (build) {
    yield* buildImages(settings, tag, directory)
    yield* save(tagFile, `${tag}\n`)
  }
  const archive = join(directory, config.output.images)
  const images = imageNames(settings, tag)
  yield* verifyArchive(archive, images, settings.PLATFORM)
  const values = nasTemplateValues(settings, tag)
  // DB=postgres selects the template with the PostgreSQL service; the SQLite template stays as it was.
  const compose = yield* fill(settings.DB === "postgres" ? "nasPostgresCompose" : "nasCompose", values)
  const serveDesk = yield* fill("serveDesk", values)
  const serveHtml = yield* fill("serveHtml", values)
  const files = {
    compose: join(directory, config.output.compose),
    serveDesk: join(directory, config.output.serveDesk),
    serveHtml: join(directory, config.output.serveHtml),
  }
  yield* save(files.compose, compose)
  yield* save(files.serveDesk, serveDesk)
  yield* save(files.serveHtml, serveHtml)
  const model = yield* readComposeModel(compose)
  yield* say(`A csomag kész: ${directory} (címke: ${tag})`)
  return { tag, images, archive, compose, model, files, secrets }
})

export type NasPackage = Effect.Success<ReturnType<typeof preparePackage>>
