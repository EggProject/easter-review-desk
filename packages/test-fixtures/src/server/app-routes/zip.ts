import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { member } from "../reviews/intake/assets.ts"
import { writeZip } from "../uploads/archive/zip-writer.ts"

const folder = process.argv[2]
if (!folder) throw new Error("Expected the archive input directory")
const decodeSpec = Schema.decodeUnknownSync(Schema.Struct({
  members: Schema.Array(Schema.Struct({ name: Schema.String, file: Schema.String })),
}))
const { members } = decodeSpec(await Bun.file(join(folder, "spec.json")).json())
const entries = await Promise.all(members.map(async ({ name, file }) =>
  member(name, await Bun.file(join(folder, file)).bytes())
))
await Effect.runPromise(writeZip(join(folder, "archive.zip"), entries).pipe(
  Effect.provide(BunFileSystem.layer)
))
