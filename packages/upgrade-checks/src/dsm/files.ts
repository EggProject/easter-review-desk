import { basename, dirname } from "node:path"
import { Effect, Option, Schema } from "effect"
import { say, sharePath } from "@easter-review-desk/deployment-settings/deployment-settings"
import { apis } from "./apis.ts"
import { Dsm } from "./client.ts"
import { dsmCodes } from "./envelope.ts"
import { DsmRefused, DsmUnexpected } from "./errors.ts"

const decodeList = Schema.decodeUnknownEffect(Schema.Struct({
  files: Schema.Array(Schema.Struct({ name: Schema.String })),
}))

const Folder = Schema.Struct({
  isdir: Schema.Boolean,
  additional: Schema.Struct({
    real_path: Schema.String,
    owner: Schema.Struct({ user: Schema.String }),
    perm: Schema.Struct({ is_acl_mode: Schema.Boolean, posix: Schema.Int }),
  }),
})
// getinfo answers a missing path with an entry that holds only its error code.
const decodeInfo = Schema.decodeUnknownEffect(Schema.Struct({
  files: Schema.Array(Schema.Union([Folder, Schema.Struct({ code: Schema.Number })])),
}))

export type FolderInfo = typeof Folder.Type.additional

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

// The owner and the permissions of a folder, or none when the folder does not exist.
export const folderInfo = Effect.fnUntraced(function* (folder: string) {
  const step = `mappa lekérdezése (${sharePath(folder)})`
  const answer = yield* Dsm.use((dsm) => dsm.request(step, apis.list, "getinfo", {
    path: JSON.stringify([sharePath(folder)]), additional: JSON.stringify(["real_path", "owner", "perm"]),
  }))
  if (!answer.success) {
    if (answer.error?.code === dsmCodes.noSuchFile) return Option.none<FolderInfo>()
    return yield* new DsmRefused({ step, ...(answer.error && { code: answer.error.code }) })
  }
  const { files } = yield* decodeInfo(answer.data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))
  const [entry] = files
  if (entry === undefined || files.length !== 1) return yield* new DsmUnexpected({ step, cause: "files" })
  if ("code" in entry) {
    if (entry.code === dsmCodes.noSuchFile) return Option.none<FolderInfo>()
    return yield* new DsmRefused({ step, code: entry.code })
  }
  if (!entry.isdir || entry.additional.real_path !== folder) return yield* new DsmUnexpected({ step, cause: "real_path" })
  return Option.some(entry.additional)
})

export const uploadFile = Effect.fnUntraced(function* (file: string, folder: string, overwrite: boolean = true) {
  yield* say(`Feltöltés: ${basename(file)} → ${sharePath(folder)}`)
  yield* Dsm.use((dsm) => dsm.upload(`feltöltés (${basename(file)})`, sharePath(folder), file, overwrite))
})

export const downloadText = (path: string) =>
  Dsm.use((dsm) => dsm.download(`letöltés (${basename(path)})`, sharePath(path)))

export const listNames = Effect.fnUntraced(function* (folder: string) {
  const step = "a NAS-mappa listázása"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.list, "list", { folder_path: JSON.stringify(sharePath(folder)) }))
  const { files } = yield* decodeList(data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))
  return files.map(({ name }) => name)
})

export const removeFile = (path: string) =>
  Dsm.use((dsm) => dsm.call(`törlés (${basename(path)})`, apis.remove, "start", { path: JSON.stringify([sharePath(path)]) }))
