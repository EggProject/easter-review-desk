import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { describeFailure, InstallError } from "./install-error.ts"

const manifest = Schema.Struct({
  manifest_version: Schema.Literal(3),
  name: Schema.String,
  version: Schema.String,
})

const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(manifest))

export type BuiltExtension = typeof manifest.Type

export async function readBuild(folder: string): Promise<BuiltExtension> {
  const file = join(folder, "manifest.json")
  let text: string
  try {
    text = await readFile(file, "utf8")
  } catch (cause) {
    throw new InstallError(
      `the extension build is missing: ${file} cannot be read (${describeFailure(cause)}). Run "bun run build" in docs/extension/product first`,
      { cause },
    )
  }
  try {
    return decodeManifest(text)
  } catch (cause) {
    throw new InstallError(`the build folder ${folder} does not hold a Manifest V3 extension: ${describeFailure(cause)}`, { cause })
  }
}
