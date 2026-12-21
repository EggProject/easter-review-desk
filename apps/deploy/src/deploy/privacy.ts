import { Effect, Schema } from "effect"
import { apis, sharePath } from "../dsm/apis.ts"
import { Dsm } from "../dsm/client.ts"
import { DsmUnexpected } from "../dsm/errors.ts"
import { Prompt } from "../terminal/prompt.ts"
import { say } from "../terminal/report.ts"

const decode = Schema.decodeUnknownEffect(Schema.Struct({
  files: Schema.Array(Schema.Struct({
    isdir: Schema.Boolean,
    additional: Schema.Struct({
      real_path: Schema.String,
      owner: Schema.Struct({ user: Schema.String }),
      perm: Schema.Struct({ is_acl_mode: Schema.Boolean, posix: Schema.Int }),
    }),
  })),
}))

class PrivateFolderRequired extends Schema.TaggedError<PrivateFolderRequired>()("PrivateFolderRequired", { folder: Schema.String }) {
  override get message() {
    return `A titkokhoz csak a telepítő rendszergazda férhet hozzá. Ellenőrizd a jogosultságokat: ${this.folder}`
  }
}

export const checkPrivacy = Effect.fnUntraced(function* (folder: string, account: string) {
  const step = "a projektmappa jogosultságai"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.list, "getinfo", {
    path: JSON.stringify([sharePath(folder)]), additional: JSON.stringify(["real_path", "owner", "perm"]),
  }))
  const { files } = yield* decode(data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))
  const [entry] = files
  if (files.length !== 1 || !entry?.isdir || entry.additional.real_path !== folder) {
    return yield* new DsmUnexpected({ step, cause: "NAS_DIR" })
  }
  const { perm } = entry.additional
  // File Station reports POSIX digits in decimal. ACL mode only describes the caller's rights.
  if (perm.is_acl_mode) {
    const prompt = yield* Prompt
    const answer = yield* prompt.line(`A File Station jogosultságvizsgálója szerint csak a telepítő rendszergazda fér hozzá a mappához és tartalmához (${folder})? [igen/nem] `)
    if (answer.trim() !== "igen") return yield* new PrivateFolderRequired({ folder })
  } else if (entry.additional.owner.user !== account || perm.posix !== 700) {
    return yield* new PrivateFolderRequired({ folder })
  }
  yield* say(`Projektmappa: ${folder} (${perm.is_acl_mode ? "ACL, kézzel ellenőrizve" : "0700"})`)
})
