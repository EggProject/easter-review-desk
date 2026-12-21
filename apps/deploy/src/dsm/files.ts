import { basename, dirname } from "node:path"
import { Effect, Schema } from "effect"
import { say } from "../terminal/report.ts"
import { apis, sharePath } from "./apis.ts"
import { Dsm } from "./client.ts"
import { DsmUnexpected } from "./errors.ts"

const decodeList = Schema.decodeUnknownEffect(Schema.Struct({
  files: Schema.Array(Schema.Struct({ name: Schema.String })),
}))

// Creates the folders and their parents; with force_parent an existing folder is no error.
export const createFolders = Effect.fnUntraced(function* (folders: readonly string[]) {
  const paths = folders.map(sharePath)
  yield* say(`Mappák: ${paths.join(", ")}`)
  yield* Dsm.use((dsm) => dsm.call("mappák létrehozása", apis.createFolder, "create", {
    folder_path: JSON.stringify(paths.map((path) => dirname(path))),
    name: JSON.stringify(paths.map((path) => basename(path))),
    force_parent: "true",
  }))
})

export const uploadFile = Effect.fnUntraced(function* (file: string, folder: string, overwrite: boolean = true) {
  yield* say(`Feltöltés: ${basename(file)} → ${sharePath(folder)}`)
  yield* Dsm.use((dsm) => dsm.upload(`feltöltés (${basename(file)})`, sharePath(folder), file, overwrite))
})

export const listNames = Effect.fnUntraced(function* (folder: string) {
  const step = "a NAS-mappa listázása"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.list, "list", { folder_path: JSON.stringify(sharePath(folder)) }))
  const { files } = yield* decodeList(data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))
  return files.map(({ name }) => name)
})

export const removeFile = (path: string) =>
  Dsm.use((dsm) => dsm.call(`törlés (${basename(path)})`, apis.remove, "start", { path: JSON.stringify([sharePath(path)]) }))
