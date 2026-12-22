import { tmpdir } from "node:os"
import { chmod, mkdtemp, realpath, rm } from "node:fs/promises"
import { join } from "node:path"
import { Context, Effect, Schema } from "effect"
import { repositoryRoot } from "../paths.ts"
import { config } from "../settings.ts"
import { Report, say } from "../terminal/report.ts"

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

// Each invocation owns exactly one freshly allocated directory. An earlier package may belong to another run.
export const workFolder = Effect.gen(function* () {
  const root = yield* WorkRoot
  const prefix = join(root, config.output.workFolder)
  const problem = (cause: unknown) => new WorkFolderProblem({ folder: prefix, cause })
  const folder = yield* Effect.acquireRelease(Effect.tryPromise({
    try: async () => {
      const target = join(await realpath(root), config.output.workFolder) + "/"
      if (target.startsWith(repositoryRoot) || repositoryRoot.startsWith(target)) {
        throw new Error("A munkamappa és a repó nem fedheti egymást.")
      }
      return mkdtemp(prefix + "-")
    },
    catch: problem,
  }), path => Effect.tryPromise({
    try: () => rm(path, { recursive: true, force: true }),
    catch: problem,
  }).pipe(
    Effect.tapError(() => Report.use(report => report.problem(`Figyelem: nem tudtam törölni, töröld kézzel: ${path}`))),
    Effect.orDie,
  ))
  yield* Effect.tryPromise({ try: () => chmod(folder, config.output.directoryMode), catch: problem })
  yield* say(`Munkamappa: ${folder}`)
  return folder
})
