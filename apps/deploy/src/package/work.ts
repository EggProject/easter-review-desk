import { tmpdir } from "node:os"
import { chmod, mkdir, realpath, rm } from "node:fs/promises"
import { join } from "node:path"
import { Context, Effect, Schema } from "effect"
import { repositoryRoot } from "../paths.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"

// The folder under which the work folder is made: the system temp folder, so nothing lands in the project.
export const WorkRoot = Context.Reference<string>("@easter-review-desk/deploy/package/WorkRoot", {
  defaultValue: () => tmpdir(),
})

export class WorkFolderProblem extends Schema.TaggedError<WorkFolderProblem>()("WorkFolderProblem", {
  folder: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `a munkamappa nem hozható létre: ${this.folder}`
  }
}

const secretNames = [config.output.authEnv, config.output.resticEnv, config.output.postgresPassword, config.output.tailscaleEnv]

const removeSecrets = (folder: string) => Effect.forEach(secretNames, (name) => Effect.tryPromise({
  try: () => rm(join(folder, name), { force: true }),
  catch: (cause) => cause,
}).pipe(Effect.catch(() => say(`Figyelem: nem tudtam törölni, töröld kézzel: ${join(folder, name)}`))), { discard: true })

// The work folder of one run: a previous one is removed, the new one is owner-only (0700), and its secret
// files are removed when the run ends, also after a failure.
export const workFolder = Effect.acquireRelease(Effect.gen(function* () {
  const root = yield* WorkRoot
  const folder = join(root, config.output.workFolder)
  yield* Effect.tryPromise({
    try: async () => {
      const target = join(await realpath(root), config.output.workFolder) + "/"
      if (target.startsWith(repositoryRoot) || repositoryRoot.startsWith(target)) {
        throw new Error("A munkamappa és a repó nem fedheti egymást.")
      }
      await rm(folder, { recursive: true, force: true })
      await mkdir(folder, { mode: config.output.directoryMode })
      await chmod(folder, config.output.directoryMode)
    },
    catch: (cause) => new WorkFolderProblem({ folder, cause }),
  })
  yield* say(`Munkamappa: ${folder}`)
  return folder
}), removeSecrets)
