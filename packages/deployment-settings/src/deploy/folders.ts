import { Effect, Option } from "effect"
import type { FolderOperations } from "./operations.ts"
import { projectFolderGuide } from "../guide/nas.ts"
import { instruct, waitForOperator } from "../guide/print.ts"
import { say } from "../terminal/report.ts"

export type FolderState =
  | { readonly _tag: "Missing"; readonly shareMissing: boolean }
  | { readonly _tag: "Open"; readonly owner: string; readonly posix: number }
  | { readonly _tag: "Acl" }
  | { readonly _tag: "Private" }

const state = (value: FolderState) => value
const share = (folder: string) => folder.split("/").slice(0, 3).join("/")

// The project folder holds the settings and the secrets. File Station shows POSIX bits in decimal; in ACL mode it
// shows only the caller's rights. The POSIX bits cannot establish privacy in that mode.
export const inspectProjectFolder = Effect.fnUntraced(function* <Session>(folderInfo: FolderOperations<Session>["folderInfo"], folder: string, account: string) {
  const info = yield* folderInfo(folder)
  if (Option.isNone(info)) return state({ _tag: "Missing", shareMissing: Option.isNone(yield* folderInfo(share(folder))) })
  const { owner, perm } = info.value
  if (perm.is_acl_mode) return state({ _tag: "Acl" })
  return owner.user === account && perm.posix === 700 ? state({ _tag: "Private" }) : state({ _tag: "Open", owner: owner.user, posix: perm.posix })
})

export const describeFolder = (folder: string, account: string, found: FolderState) => {
  switch (found._tag) {
    case "Missing": return `A projektmappa még nincs meg a NAS-on: ${folder}`
    case "Open": return `A projektmappához más is hozzáférhet (tulajdonos: ${found.owner}, mód: ${String(found.posix)}); csak a(z) ${account} férhet hozzá (0700).`
    case "Acl": return `Projektmappa: ${folder} (ACL). A DSM csak a bejelentkezett fiók jogait mutatja.`
    case "Private": return `Projektmappa: ${folder} (0700, csak a(z) ${account} férhet hozzá)`
  }
}

export const folderGuide = (folder: string, account: string, found: FolderState) =>
  projectFolderGuide(folder, account, found._tag === "Missing", found._tag === "Missing" && found.shareMissing)

// Recheck after DSM session renewal, without repeating an unchanged ACL notice.
export const ensureProjectFolder = Effect.fnUntraced(function* <Session>(folderInfo: FolderOperations<Session>["folderInfo"], folder: string, account: string, previous?: FolderState) {
  for (;;) {
    const found = yield* inspectProjectFolder(folderInfo, folder, account)
    if (found._tag !== "Acl" || previous?._tag !== "Acl") yield* say(describeFolder(folder, account, found))
    if (found._tag === "Private" || found._tag === "Acl") return found
    yield* instruct(folderGuide(folder, account, found))
    yield* waitForOperator("Ha kész, nyomj Entert: a telepítő újra ellenőrzi a mappát. ")
  }
})
