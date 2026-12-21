import { Effect, Option } from "effect"
import { folderInfo } from "../dsm/files.ts"
import { projectFolderGuide } from "../guide/nas.ts"
import { instruct, waitForOperator } from "../guide/print.ts"
import { Prompt } from "../terminal/prompt.ts"
import { say } from "../terminal/report.ts"

export type FolderState =
  | { readonly _tag: "Missing"; readonly shareMissing: boolean }
  | { readonly _tag: "Open"; readonly owner: string; readonly posix: number }
  | { readonly _tag: "Acl" }
  | { readonly _tag: "Private" }

const state = (value: FolderState) => value
const share = (folder: string) => folder.split("/").slice(0, 3).join("/")

// The project folder holds the settings and the secrets. File Station shows POSIX bits in decimal; in ACL mode it
// shows only the caller's rights, so there the operator checks with the Permission Inspector.
export const inspectProjectFolder = Effect.fnUntraced(function* (folder: string, account: string) {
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
    case "Acl": return `A projektmappa ACL-jogokkal védett: ${folder}; a jogait a Jogosultságvizsgálóval kell ellenőrizni.`
    case "Private": return `Projektmappa: ${folder} (0700, csak a(z) ${account} férhet hozzá)`
  }
}

export const folderGuide = (folder: string, account: string, found: FolderState) =>
  projectFolderGuide(folder, account, found._tag === "Missing", found._tag === "Missing" && found.shareMissing)

// Checks the project folder until it exists and only the deploying administrator can reach it. A missing step is
// printed again after every failed check.
export const ensureProjectFolder = Effect.fnUntraced(function* (folder: string, account: string) {
  for (;;) {
    const found = yield* inspectProjectFolder(folder, account)
    if (found._tag === "Private") return yield* say(describeFolder(folder, account, found))
    if (found._tag === "Acl") {
      yield* say("A DSM csak a bejelentkezett fiók jogait mutatja. Ellenőrizd a projektmappát a File Station Jogosultságvizsgálójával, mielőtt titkok kerülnek bele.")
      const prompt = yield* Prompt
      const answer = (yield* prompt.confirm(`A File Station Jogosultságvizsgálója (Permission Inspector) szerint csak a(z) ${account} fér hozzá a(z) ${folder} mappához és tartalmához? [igen/nem] `)).trim().toLowerCase()
      if (["igen", "i", "yes", "y"].includes(answer)) return yield* say(`Projektmappa: ${folder} (ACL, a Jogosultságvizsgálóval ellenőrizve)`)
      if (!["nem", "n", "no"].includes(answer)) {
        yield* say("Válassz igent vagy nemet (i/n).")
        continue
      }
      yield* say("Következő teendő a projektmappa hozzáférésének beállítása.")
    } else {
      yield* say(describeFolder(folder, account, found))
    }
    yield* instruct(folderGuide(folder, account, found))
    yield* waitForOperator("Ha kész, nyomj Entert: a telepítő újra ellenőrzi a mappát. ")
  }
})
